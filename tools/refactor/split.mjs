// Moves whole declarations to other files, word for word, and updates every import.
//   node tools/refactor/split.mjs <plan.txt>
// The plan: a file path at the start of a line, then indented lines "new-file: name name …".
// Helpers that only the moved ones use go with them.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const posix = path.posix;
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "apps", "packages"], {
  encoding: "utf8",
  maxBuffer: 1e9,
})
  .split("\n")
  .filter((f) => /\.(js|mjs|ts|tsx)$/.test(f) && fs.existsSync(f));
const texts = new Map(files.map((f) => [f, fs.readFileSync(f, "utf8").replaceAll("\r\n", "\n")]));
const touched = new Set();
const ENDINGS = ["", ".ts", ".tsx", ".js", ".mjs", "/index.ts", "/index.js"];
const parse = (file) =>
  ts.createSourceFile(
    file,
    texts.get(file),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx")
      ? ts.ScriptKind.TSX
      : file.endsWith(".ts")
        ? ts.ScriptKind.TS
        : ts.ScriptKind.JS,
  );

function resolve(from, address) {
  const base = address.startsWith("@/")
    ? "apps/web/src/" + address.slice(2)
    : address.startsWith(".")
      ? posix.join(posix.dirname(from), address)
      : null;
  return base && ENDINGS.map((e) => base + e).find((f) => texts.has(f));
}
function addressOf(from, to) {
  const web = to.startsWith("apps/web/src/");
  const target = web ? to.replace(/\.(ts|tsx)$/, "") : to;
  if (web && from.startsWith("apps/web/src/") && posix.dirname(from) !== posix.dirname(to))
    return "@/" + target.slice(13);
  const r = posix.relative(posix.dirname(from), target);
  return r.startsWith(".") ? r : "./" + r;
}
/** Every free name used inside a node (property names left out). */
function namesUsed(node) {
  const used = new Set();
  const visit = (n) => {
    if (ts.isIdentifier(n)) {
      const p = n.parent;
      const isProperty =
        (ts.isPropertyAccessExpression(p) && p.name === n) ||
        (ts.isPropertyAssignment(p) && p.name === n) ||
        (ts.isJsxAttribute(p) && p.name === n) ||
        (ts.isPropertySignature(p) && p.name === n) ||
        (ts.isMethodDeclaration(p) && p.name === n) ||
        (ts.isBindingElement(p) && p.propertyName === n) ||
        (ts.isQualifiedName(p) && p.right === n);
      if (!isProperty) used.add(n.text);
    }
    n.jsDoc?.forEach(() => {});
    ts.forEachChild(n, visit);
  };
  visit(node);
  return used;
}
function declared(s) {
  if (ts.isVariableStatement(s)) {
    const out = [];
    const add = (name) =>
      ts.isIdentifier(name)
        ? out.push(name.text)
        : name.elements.forEach((e) => e.name && add(e.name));
    s.declarationList.declarations.forEach((d) => add(d.name));
    return out;
  }
  return s.name && !ts.isImportDeclaration(s) ? [s.name.text] : [];
}
const isExported = (s) => s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
const isType = (s) => ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s);

/** The imports of a file: local name to how it is written. */
function importsOf(source) {
  const list = [];
  for (const s of source.statements) {
    if (!ts.isImportDeclaration(s)) continue;
    const address = s.moduleSpecifier.text;
    const c = s.importClause;
    if (!c) {
      list.push({ address, side: true, s });
      continue;
    }
    const typeOnly = c.isTypeOnly;
    if (c.name) list.push({ address, local: c.name.text, kind: "default", typeOnly, s });
    if (c.namedBindings && ts.isNamespaceImport(c.namedBindings))
      list.push({ address, local: c.namedBindings.name.text, kind: "all", typeOnly, s });
    else
      c.namedBindings?.elements.forEach((e) =>
        list.push({
          address,
          local: e.name.text,
          name: (e.propertyName ?? e.name).text,
          kind: "named",
          typeOnly: typeOnly || e.isTypeOnly,
          s,
        }),
      );
  }
  return list;
}
function writeImports(list) {
  const groups = new Map();
  for (const i of list) {
    const key = i.address;
    if (!groups.has(key)) groups.set(key, { named: new Map(), address: i.address });
    const g = groups.get(key);
    if (i.side) g.side = true;
    else if (i.kind === "default") {
      g.default = i.local;
      g.defaultType = i.typeOnly;
    } else if (i.kind === "all") {
      g.all = i.local;
      g.allType = i.typeOnly;
    } else g.named.set(i.local, i);
  }
  const lines = [];
  for (const g of groups.values()) {
    if (g.side) lines.push(`import "${g.address}";`);
    if (g.all) lines.push(`import ${g.allType ? "type " : ""}* as ${g.all} from "${g.address}";`);
    const named = [...g.named.values()];
    if (!g.default && !named.length) continue;
    const allTypes = named.length && named.every((n) => n.typeOnly) && (!g.default || false);
    const inner = named
      .map(
        (n) =>
          (n.typeOnly && !allTypes ? "type " : "") +
          (n.name === n.local ? n.local : `${n.name} as ${n.local}`),
      )
      .join(", ");
    if (g.default && g.defaultType) {
      lines.push(`import type ${g.default} from "${g.address}";`);
      if (named.length) lines.push(`import { ${inner} } from "${g.address}";`);
      continue;
    }
    lines.push(
      `import ${allTypes ? "type " : ""}${[g.default, named.length ? `{ ${inner} }` : null].filter(Boolean).join(", ")} from "${g.address}";`,
    );
  }
  return lines.join("\n");
}
/** The first import's comment block (the file's own note), and the text of each statement. */
function layout(source) {
  const text = source.text;
  const statements = source.statements.map((s) => ({
    s,
    text: text.slice(s.getFullStart(), s.end),
  }));
  // A note of the whole file (a blank line after it) stays on top of the file
  const first = statements.findIndex(({ s }) => !ts.isImportDeclaration(s));
  if (first > 0) {
    const all = statements[first].text;
    const own = /^\s*((?:\/\/[^\n]*\n)+|\/\*(?!\*)[\s\S]*?\*\/\n)(?=\n)/.exec(all);
    if (own) {
      statements[first].text = all.slice(own[0].length);
      statements.fileNote = own[1].trimEnd();
    }
  }
  // A comment on the same line as the end of a statement belongs to it
  for (let i = 0; i + 1 < statements.length; i += 1) {
    const trail = statements[i + 1].text.match(/^[ \t]*\/\/[^\n]*/);
    if (trail) {
      statements[i].text += trail[0];
      statements[i + 1].text = statements[i + 1].text.slice(trail[0].length);
    }
  }
  return statements;
}

/** Replaces the imports of the moved names in one other file. */
function updateImporter(file, old, targetOf) {
  let text = texts.get(file);
  if (!text.includes(posix.basename(old).replace(/\.\w+$/, ""))) return;
  const source = parse(file);
  const edits = [];
  for (const s of source.statements) {
    if (!(ts.isImportDeclaration(s) || (ts.isExportDeclaration(s) && s.moduleSpecifier))) continue;
    if (resolve(file, s.moduleSpecifier.text) !== old) continue;
    const bindings = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : s.exportClause;
    if (!bindings?.elements) continue;
    const moved = bindings.elements.filter((e) => targetOf.has((e.propertyName ?? e.name).text));
    if (!moved.length) continue;
    const word = ts.isImportDeclaration(s) ? "import" : "export";
    const typeWord = (ts.isImportDeclaration(s) ? s.importClause.isTypeOnly : s.isTypeOnly)
      ? "type "
      : "";
    const byTarget = new Map([[old, bindings.elements.filter((e) => !moved.includes(e))]]);
    for (const e of moved) {
      const t = targetOf.get((e.propertyName ?? e.name).text);
      byTarget.set(t, [...(byTarget.get(t) ?? []), e]);
    }
    const lines = [];
    for (const [target, elements] of byTarget) {
      const first = target === old && s.importClause?.name ? s.importClause.name.text : null;
      if (target === file || (!elements.length && !first)) continue;
      const inner = elements.length ? `{ ${elements.map((e) => e.getText()).join(", ")} }` : null;
      lines.push(
        `${word} ${typeWord}${[first, inner].filter(Boolean).join(", ")} from "${target === old ? s.moduleSpecifier.text : addressOf(file, target)}";`,
      );
    }
    edits.push([s.getStart(), s.end, lines.join("\n")]);
  }
  const visit = (n) => {
    if (
      ts.isCallExpression(n) &&
      n.arguments[0] &&
      ts.isStringLiteralLike(n.arguments[0]) &&
      resolve(file, n.arguments[0].text) === old
    )
      console.log(
        `  look at ${file}: ${n.expression.getText().slice(0, 30)}("${n.arguments[0].text}")`,
      );
    ts.forEachChild(n, visit);
  };
  visit(source);
  for (const [a, b, t] of edits.reverse()) text = text.slice(0, a) + t + text.slice(b);
  if (edits.length) {
    texts.set(file, text);
    touched.add(file);
  }
}

function split(old, plan) {
  const source = parse(old);
  const imports = importsOf(source);
  const whole = layout(source);
  const parts = whole.filter(({ s }) => !ts.isImportDeclaration(s));
  const items = parts.map((p) => ({
    ...p,
    names: declared(p.s),
    used: namesUsed(p.s),
    target: old,
  }));
  const owner = new Map(items.flatMap((i) => i.names.map((n) => [n, i])));
  for (const [target, names] of plan)
    for (const n of names) {
      if (!owner.has(n)) throw new Error(`${old}: no ${n}`);
      owner.get(n).target = target;
      owner.get(n).chosen = true;
    }
  // Private helpers follow the only file that uses them
  for (let again = true; again;) {
    again = false;
    for (const i of items) {
      if (i.chosen || !i.names.length || isExported(i.s)) continue;
      const users = new Set(
        items.filter((o) => o !== i && i.names.some((n) => o.used.has(n))).map((o) => o.target),
      );
      if (users.size === 1 && !users.has(i.target)) {
        i.target = [...users][0];
        again = true;
      }
    }
  }
  const targetOf = new Map(
    items.filter((i) => i.target !== old).flatMap((i) => i.names.map((n) => [n, i.target])),
  );
  const firstImport = source.statements.find((s) => ts.isImportDeclaration(s));
  const all = [old, ...plan.map(([t]) => t)];
  const links = new Map();
  const results = new Map();
  for (const file of all) {
    const mine = items.filter((i) => i.target === file);
    const used = new Set(mine.flatMap((i) => [...i.used]));
    const needed = imports
      .filter((i) => (i.side ? file === old : used.has(i.local)))
      .map((i) => {
        const r = resolve(old, i.address);
        return r && file !== old
          ? {
              ...i,
              address:
                r === file
                  ? null
                  : /\.(js|mjs)$/.test(file) || !i.address.startsWith(".")
                    ? i.address.startsWith(".")
                      ? addressOf(file, r)
                      : i.address
                    : addressOf(file, r),
            }
          : i;
      })
      .filter((i) => i.address);
    for (const [name, i] of owner) {
      if (i.target === file || !used.has(name)) continue;
      i.mustExport = true;
      needed.push({
        address: addressOf(file, i.target),
        local: name,
        name,
        kind: "named",
        typeOnly: isType(i.s),
      });
      links.set(file, (links.get(file) ?? new Set()).add(i.target));
    }
    results.set(file, { mine, needed });
  }
  for (const [file, { mine, needed }] of results) {
    const body = mine.map((i) => {
      if (!i.mustExport || isExported(i.s))
        return i.text.replace(/^\n+/, "\n\n").replace(/^(?=\S)/, "\n");
      const at =
        i.s.getStart() -
        i.s.getFullStart() +
        (i.text.length - (i.s.end - i.s.getFullStart()) < 0
          ? i.text.length - (i.s.end - i.s.getFullStart())
          : 0);
      return i.text.slice(0, at) + "export " + i.text.slice(at);
    });
    let head =
      file === old && firstImport
        ? source.text.slice(firstImport.getFullStart(), firstImport.getStart())
        : "";
    if (file !== old && texts.has(file)) {
      // Joins a file that exists
      const other = parse(file);
      const known = importsOf(other).filter(
        (i) => !(resolve(file, i.address ?? "") === old && targetOf.get(i.name) === file),
      );
      const first = other.statements.find((s) => ts.isImportDeclaration(s));
      const rest = layout(other)
        .filter(({ s }) => !ts.isImportDeclaration(s))
        .map((p) => p.text);
      const start = first ? other.text.slice(first.getFullStart(), first.getStart()) : "";
      texts.set(
        file,
        start +
          writeImports([...known, ...needed.filter((n) => resolve(file, n.address) !== file)]) +
          "\n" +
          rest.join("") +
          body.join("") +
          "\n",
      );
    } else
      texts.set(
        file,
        head +
          writeImports(needed) +
          "\n" +
          (file === old && whole.fileNote ? "\n" + whole.fileNote + "\n\n" : "") +
          body.join("") +
          "\n" +
          (file === old ? source.text.slice(source.statements.at(-1).end).replace(/^\s*/, "") : ""),
      );
    touched.add(file);
  }
  for (const [a, set] of links)
    for (const b of set)
      if (a < b && links.get(b)?.has(a)) {
        const need = (x, y) =>
          [...owner]
            .filter(([n, i]) => i.target === y && results.get(x).mine.some((m) => m.used.has(n)))
            .map(([n]) => n);
        console.log(
          `  CIRCLE ${posix.basename(a)} uses ${need(a, b)} | ${posix.basename(b)} uses ${need(b, a)}`,
        );
      }
  for (const file of texts.keys()) if (!all.includes(file)) updateImporter(file, old, targetOf);
  console.log(
    `${posix.basename(old)}: ${all.map((f) => `${posix.basename(f)} ${texts.get(f).split("\n").length}`).join(", ")}`,
  );
}

let current = null;
const plans = [];
for (const line of fs.readFileSync(process.argv[2], "utf8").split(/\r?\n/)) {
  if (!line.trim() || line.startsWith("#")) continue;
  if (!/^\s/.test(line)) {
    current = [line.trim(), []];
    plans.push(current);
    continue;
  }
  const at = line.indexOf(":");
  const target = line.slice(0, at).trim();
  current[1].push([
    target.startsWith("apps/") ? target : posix.join(posix.dirname(current[0]), target),
    line
      .slice(at + 1)
      .trim()
      .split(/\s+/),
  ]);
}
for (const [old, plan] of plans) split(old, plan);
if (process.argv[3] === "try") process.exit(0);
for (const file of touched) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, texts.get(file));
}
for (let i = 0; i < touched.size; i += 40)
  execFileSync(
    "npx",
    ["prettier", "--write", "--log-level", "warn", ...[...touched].slice(i, i + 40)],
    { shell: true, stdio: "inherit" },
  );
