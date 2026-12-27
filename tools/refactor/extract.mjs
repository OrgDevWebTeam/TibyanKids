// Moves a block of a long component into a component of its own, word for word; or some of its statements into a hook.
//   node extract.mjs <plan>
// The plan: "file:Component", then indented lines
//   "120-160 NewName | its note"        the JSX element on these lines
//   "hook 20-60 useName | its note"     the statements on these lines
//   "@ other-file.tsx" after the note moves it there (with split.mjs)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = path.resolve("apps/web").replaceAll("\\", "/");
const plan = [];
for (const line of fs.readFileSync(process.argv[2], "utf8").split(/\r?\n/)) {
  if (!line.trim()) continue;
  if (!/^\s/.test(line)) {
    const [f, c] = line.trim().split(":");
    plan.push({ file: `${root}/src/${f}`, component: c, items: [] });
    continue;
  }
  const m = /^\s+(hook )?(\d+)-(\d+) (\w+) \| ([^@]+?)(?: @ (\S+))?\s*$/.exec(line);
  if (!m) throw new Error("bad line: " + line);
  plan
    .at(-1)
    .items.push({ hook: !!m[1], from: +m[2], to: +m[3], name: m[4], note: m[5], target: m[6] });
}
const config = ts.getParsedCommandLineOfConfigFile(
  root + "/tsconfig.json",
  {},
  { ...ts.sys, onUnRecoverableConfigFileDiagnostic: console.error },
);
const program = ts.createProgram(config.fileNames, { ...config.options, noEmit: true });
const checker = program.getTypeChecker();
const F = ts.NodeBuilderFlags,
  flags =
    F.NoTruncation |
    F.UseAliasDefinedOutsideCurrentScope |
    (F.UseSingleQuotesForStringLiteralType * 0) |
    F.UseStructuralFallback;
const splits = new Map();
const wanted = new Map();
const MOST_PROPS = 12;
const REACT =
  /^(Dispatch|SetStateAction|RefObject|ActionDispatch|ReactNode|CSSProperties|Ref|RefCallback|FormEvent|KeyboardEvent|SyntheticEvent|ComponentType|FocusEvent)$/;
// The parts of the dictionary, by their type
const dictionaryPaths = new Map();
{
  const home = program.getSourceFile(root + "/src/shared/i18n/locale-data.ts");
  const alias = home.statements.find(
    (x) => ts.isTypeAliasDeclaration(x) && x.name.text === "Dictionary",
  );
  const walk = (type, at, depth) => {
    if (depth > 5 || !(type.flags & ts.TypeFlags.Object) || dictionaryPaths.has(type)) return;
    dictionaryPaths.set(type, at);
    for (const p of type.getProperties())
      walk(checker.getTypeOfSymbol(p), `${at}["${p.name}"]`, depth + 1);
  };
  walk(checker.getTypeAtLocation(alias.name), "Dictionary", 0);
}
/** Where a type that is named in another type comes from. */
function homeInType(type, name, depth = 0, seen = new Set()) {
  if (!type || depth > 6 || seen.has(type)) return null;
  seen.add(type);
  for (const symbol of [type.aliasSymbol, type.symbol])
    if (symbol?.name === name && symbol.declarations?.[0])
      return symbol.declarations[0].getSourceFile().fileName;
  const inner = [
    ...(type.aliasTypeArguments ?? []),
    ...(type.types ?? []),
    ...(type.flags & ts.TypeFlags.Object && type.objectFlags & ts.ObjectFlags.Reference
      ? checker.getTypeArguments(type)
      : []),
  ];
  for (const sign of type.getCallSignatures?.() ?? []) {
    inner.push(sign.getReturnType());
    for (const p of sign.getParameters()) inner.push(checker.getTypeOfSymbol(p));
  }
  if (type.flags & ts.TypeFlags.Object && inner.length < 40)
    for (const p of type.getProperties().slice(0, 40)) inner.push(checker.getTypeOfSymbol(p));
  for (const t of inner) {
    const home = homeInType(t, name, depth + 1, seen);
    if (home) return home;
  }
  return null;
}
// Every exported type, by name: where it is
const typeHomes = new Map();
for (const file of program.getSourceFiles()) {
  if (!file.fileName.startsWith(root + "/src/") && !/packages\/contracts\/src/.test(file.fileName))
    continue;
  for (const x of file.statements)
    if (
      (ts.isTypeAliasDeclaration(x) || ts.isInterfaceDeclaration(x)) &&
      x.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    )
      typeHomes.set(x.name.text, [...(typeHomes.get(x.name.text) ?? []), file.fileName]);
}

for (const { file, component, items } of plan) {
  const s = program.getSourceFile(file);
  if (!s) throw new Error("no file " + file);
  const text = s.text;
  const line = (p) => s.getLineAndCharacterOfPosition(p).line + 1;
  const statement = s.statements.find(
    (x) =>
      (ts.isFunctionDeclaration(x) && x.name?.text === component) ||
      (ts.isVariableStatement(x) && x.declarationList.declarations[0].name.getText() === component),
  );
  if (!statement) throw new Error("no component " + component);
  const f = ts.isFunctionDeclaration(statement)
    ? statement
    : statement.declarationList.declarations[0].initializer;
  const inside = (n, a) => n.getStart() >= a.getStart() && n.end <= a.end;
  const edits = [],
    added = [],
    imports = new Map();

  /** The variables of the component that a piece of code uses. */
  function localsOf(nodes) {
    const found = new Map();
    const visit = (n) => {
      if (ts.isIdentifier(n)) {
        const p = n.parent;
        const property =
          (ts.isPropertyAccessExpression(p) && p.name === n) ||
          (ts.isJsxAttribute(p) && p.name === n) ||
          (ts.isPropertyAssignment(p) && p.name === n) ||
          (ts.isBindingElement(p) && p.propertyName === n);
        if (!property) {
          const symbol = ts.isShorthandPropertyAssignment(p)
            ? checker.getShorthandAssignmentValueSymbol(p)
            : checker.getSymbolAtLocation(n);
          const d = symbol?.valueDeclaration;
          if (
            d &&
            d.getSourceFile() === s &&
            inside(d, f) &&
            d !== f &&
            !nodes.some((x) => inside(d, x)) &&
            !found.has(symbol)
          )
            found.set(symbol, n);
        }
      }
      ts.forEachChild(n, visit);
    };
    nodes.forEach(visit);
    return found;
  }
  /** The declaration statement of a variable that can simply be worked out again: the texts, and small helpers of them. */
  function again(symbol, seen = new Set()) {
    if (seen.has(symbol)) return null;
    seen.add(symbol);
    let d = symbol.valueDeclaration,
      element = null;
    if (ts.isBindingElement(d)) {
      element = d;
      if (!ts.isObjectBindingPattern(d.parent) || d.dotDotDotToken) return null;
      d = d.parent.parent;
    }
    if (!ts.isVariableDeclaration(d) || !d.initializer || !(d.parent.flags & ts.NodeFlags.Const))
      return null;
    const i = d.initializer;
    const base = { d, element, needs: [] };
    if (
      ts.isCallExpression(i) &&
      i.arguments.length === 0 &&
      /^use(I18n|Text|Words|Labels|Data|KindName|StepName|Ages)$/.test(i.expression.getText())
    )
      return base;
    const okRoot = (e) => {
      while (ts.isPropertyAccessExpression(e)) e = e.expression;
      return ts.isIdentifier(e) ? e : null;
    };
    const r = okRoot(i);
    const nodes =
      r && (r !== i || element)
        ? [i]
        : ts.isArrowFunction(i) && i.end - i.getStart() < 160 && !ts.isBlock(i.body)
          ? [i]
          : null;
    if (!nodes) return null;
    for (const [inner] of localsOf(nodes)) {
      const o = again(inner, seen);
      if (!o) return null;
      base.needs.push(inner);
    }
    if (r && base.needs.length === 0) return null;
    return base;
  }
  function typeOf(node, name) {
    let type = checker.getTypeAtLocation(node);
    if (type.flags & ts.TypeFlags.Literal && !(type.flags & ts.TypeFlags.BooleanLiteral))
      type = checker.getBaseTypeOfLiteralType(type);
    if (/^(ReactElement|Element)$/.test(type.symbol?.name ?? "")) {
      need("react", "ReactNode");
      return "ReactNode";
    }
    if (dictionaryPaths.has(type)) {
      need("@/shared/i18n/locale-data", "Dictionary");
      return dictionaryPaths.get(type);
    }
    let out = checker.typeToString(type, statement, flags);
    out = out.replace(/import\("([^"]+)"\)\.((?:\w+\.)*\w+)/g, (_, from, what) => {
      const first = what.split(".")[0];
      if (/@types\/react\//.test(from)) {
        if (what.startsWith("JSX.")) {
          need("react", "ReactNode");
          return "ReactNode";
        }
        need("react", first);
        return what;
      }
      const full = from.replaceAll("\\", "/");
      if (full.startsWith(root + "/src/")) need("@/" + full.slice(root.length + 5), first);
      else if (/packages\/ui\/src/.test(full)) need("@tibyan/ui", first);
      else if (/packages\/contracts\/src/.test(full))
        need("@tibyan/contracts/" + full.split("/contracts/src/")[1], first);
      else need(from, first);
      return what;
    });
    out = out.replace(/\b(?:React\.)?JSX\.Element\b/g, () => {
      need("react", "ReactNode");
      return "ReactNode";
    });
    // Types of other files that are not imported here yet
    const here = new Set(
      s.statements.flatMap((x) =>
        ts.isImportDeclaration(x)
          ? [
              x.importClause?.name?.text,
              ...(x.importClause?.namedBindings?.elements?.map((e) => e.name.text) ?? []),
            ]
          : [x.name?.text],
      ),
    );
    for (const [, word] of out
      .replace(/"[^"]*"/g, "")
      .matchAll(/(?<![\w.])([A-Z]\w+)(?!\w*\??:)/g)) {
      if (here.has(word) || [...imports.values()].some((n) => n.has(word))) continue;
      if (/^(NavigateFunction|SetURLSearchParams|Location)$/.test(word)) {
        need("react-router", word);
        continue;
      }
      if (REACT.test(word)) {
        need("react", word);
        continue;
      }
      const sure = homeInType(type, word);
      const homes =
        sure && /\/src\//.test(sure) && !/node_modules\/\.pnpm/.test(sure)
          ? [sure]
          : typeHomes.get(word);
      if (!homes) {
        if (
          !/^(Intl|Iterable|Record|Partial|Omit|Pick|Set|Map|Promise|Date|Blob|File|Element|Error|Array|Exclude|Extract|NonNullable|Readonly|ReadonlySet|HTML\w+|MediaStream|KeyboardEvent|AbortSignal|SVG\w+|DOMRect|Event|ReturnType|FormData|AudioContext)$/.test(
            word,
          )
        )
          console.log(`  no type: ${component}.${name}: ${word}`);
        continue;
      }
      if (homes.length > 1)
        console.log(
          `  which type: ${component}.${name}: ${word} ${homes.map((h) => path.basename(h)).join(" ")}`,
        );
      const home = homes[0];
      need(
        home.startsWith(root + "/src/")
          ? "@/" + home.slice(root.length + 5).replace(/\.tsx?$/, "")
          : "@tibyan/contracts/" + home.split("/contracts/src/")[1].replace(/\.ts$/, ""),
        word,
      );
    }
    if (out.length > 160)
      console.log(`  long type: ${component}.${name}: ${out.length} letters ${out.slice(0, 90)}`);
    return out;
  }
  const need = (from, name) => (
    from.startsWith("@/") &&
      wanted.set(
        root + "/src/" + from.slice(2),
        (wanted.get(root + "/src/" + from.slice(2)) ?? new Set()).add(name),
      ),
    imports.set(from, (imports.get(from) ?? new Set()).add(name))
  );

  for (const item of items) {
    let nodes;
    if (item.hook) {
      nodes = f.body.statements.filter(
        (x) => line(x.getStart()) >= item.from && line(x.end) <= item.to,
      );
      if (!nodes.length) throw new Error("no statements " + item.name);
    } else {
      let best = null;
      const visit = (n) => {
        if (best) return;
        if (
          (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) &&
          line(n.getStart()) === item.from &&
          line(n.end) === item.to
        ) {
          best = n;
          return;
        }
        ts.forEachChild(n, visit);
      };
      visit(f.body);
      if (!best)
        throw new Error(`${component}: no element at ${item.from}-${item.to} for ${item.name}`);
      nodes = [best];
    }
    const locals = localsOf(nodes);
    // What can be worked out again there, in its first order
    const redo = new Map(),
      props = [];
    const take = (symbol) => {
      const r = again(symbol);
      if (!r) return false;
      r.needs.forEach(take);
      const entry = redo.get(r.d) ?? { elements: new Set() };
      if (r.element) entry.elements.add(r.element);
      redo.set(r.d, entry);
      return true;
    };
    for (const [symbol, node] of locals)
      if (!take(symbol)) props.push({ name: symbol.name, node, symbol });
    if (props.length > MOST_PROPS || props.some((p) => p.name === "key" || p.name === "ref")) {
      console.log(
        `  left: ${component} ${item.name}: ${props.length} ${props.map((p) => p.name).join(" ")}`,
      );
      continue;
    }
    const lines = [...redo]
      .sort((a, b) => a[0].pos - b[0].pos)
      .map(
        ([d, { elements }]) =>
          `const ${
            elements.size
              ? `{ ${[...elements]
                  .sort((a, b) => a.pos - b.pos)
                  .map((e) => e.getText())
                  .join(", ")} }`
              : d.name.getText()
          } = ${d.initializer.getText()};`,
      );
    const types = props.map((p) => {
      const d = p.symbol.valueDeclaration;
      const optional = ts.isBindingElement(d) && false;
      return `${p.name}${optional ? "?" : ""}: ${typeOf(p.node, p.name)};`;
    });
    const propsType = `${item.name[0].toUpperCase() + item.name.slice(1)}Props`;
    const names = props.map((p) => p.name).join(", ");
    if (!item.hook) {
      const node = nodes[0];
      const open = ts.isJsxElement(node) ? node.openingElement : node;
      const key = open.attributes?.properties.find(
        (a) => ts.isJsxAttribute(a) && a.name.getText() === "key",
      );
      let body = node.getText();
      if (key)
        body =
          body.slice(0, key.getStart() - node.getStart()) + body.slice(key.end - node.getStart());
      const parent = node.parent;
      const call = `<${item.name}${key ? " " + key.getText() : ""}${props.map((p) => ` ${p.name}={${p.name}}`).join("")} />`;
      edits.push([node.getStart(), node.end, call]);
      added.push(
        `\n${types.length ? `type ${propsType} = {\n${types.join("\n")}\n};\n` : ""}\n/** ${item.note} */\nfunction ${item.name}(${props.length ? `{ ${names} }: ${propsType}` : ""}) {\n${lines.join("\n")}\nreturn (\n${body}\n);\n}\n`,
      );
      void parent;
    } else {
      const declared = [];
      for (const x of nodes) {
        const add = (name) =>
          ts.isIdentifier(name)
            ? declared.push(name)
            : name.elements.forEach((e) => e.name && add(e.name));
        if (ts.isVariableStatement(x)) x.declarationList.declarations.forEach((d) => add(d.name));
        else if (x.name) declared.push(x.name);
        const hasReturn = (n) =>
          ts.isReturnStatement(n) || (!ts.isFunctionLike(n) && ts.forEachChild(n, hasReturn));
        if (hasReturn(x)) throw new Error(item.name + " has a return");
      }
      const outside = new Set();
      const visit = (n) => {
        if (nodes.includes(n)) return;
        if (ts.isIdentifier(n)) {
          const sym = ts.isShorthandPropertyAssignment(n.parent)
            ? checker.getShorthandAssignmentValueSymbol(n.parent)
            : checker.getSymbolAtLocation(n);
          if (sym) outside.add(sym);
        }
        ts.forEachChild(n, visit);
      };
      visit(f.body);
      const result = declared
        .filter((n) => outside.has(checker.getSymbolAtLocation(n)))
        .map((n) => n.text);
      const a = nodes[0].getFullStart(),
        b = nodes.at(-1).end;
      const few = props.length <= 2;
      const call = `${item.name}(${few ? names : `{ ${names} }`})`;
      edits.push([a, b, `\n${result.length ? `const { ${result.join(", ")} } = ` : ""}${call};`]);
      const args = !props.length
        ? ""
        : few
          ? types.map((t) => t.slice(0, -1)).join(", ")
          : `{ ${names} }: ${propsType}`;
      added.push(
        `\n${few ? "" : `type ${propsType} = {\n${types.join("\n")}\n};\n`}\n/** ${item.note} */\nfunction ${item.name}(${args}) {\n${lines.join("\n")}${text.slice(a, b)}\n${result.length ? `return { ${result.join(", ")} };\n` : ""}}\n`,
      );
      for (const p of props) {
        const d = p.symbol.valueDeclaration;
        if (d.pos > b && !ts.isFunctionDeclaration(d))
          console.log(`  later: ${item.name} uses ${p.name}`);
      }
    }
    if (props.length > 12) console.log(`  many: ${item.name} ${props.length}: ${names}`);
    if (item.target) {
      const key = file.slice(root.length - "apps/web".length);
      const old = splits.get(key) ?? new Map();
      old.set(item.target, [...(old.get(item.target) ?? []), item.name]);
      splits.set(key, old);
    }
  }
  let out = text;
  const end = statement.end;
  out = out.slice(0, end) + "\n" + added.join("") + out.slice(end);
  for (const [a, b, t] of edits.sort((x, y) => y[0] - x[0]))
    out = out.slice(0, a) + t + out.slice(b);
  // Imports of the types
  for (const [from, names] of imports) {
    const own = s.statements.filter(ts.isImportDeclaration);
    const known = new Set(
      own.flatMap((x) => x.importClause?.namedBindings?.elements?.map((e) => e.name.text) ?? []),
    );
    const missing = [...names].filter((n) => !known.has(n));
    if (missing.length)
      out = `import { ${missing.map((n) => "type " + n).join(", ")} } from "${from}";\n` + out;
  }
  fs.writeFileSync(file, out);
}
const files = [...new Set(plan.map((p) => p.file))];
// The types that the new code imports are exported where they are
for (const [home, names] of wanted) {
  const at = [".ts", ".tsx"].map((e) => home + e).find((f) => fs.existsSync(f));
  if (!at) continue;
  const old = fs.readFileSync(at, "utf8");
  let text = old;
  for (const n of names)
    text = text.replace(new RegExp(`^(type|interface) ${n}\\b`, "m"), "export $1 " + n);
  if (text !== old) fs.writeFileSync(at, text);
}
execFileSync("npx", ["prettier", "--write", "--log-level", "warn", ...files.map((f) => `"${f}"`)], {
  shell: true,
  stdio: "inherit",
});
if (splits.size) {
  const list =
    [...splits]
      .map(([f, m]) => `${f}\n${[...m].map(([t, n]) => `  ${t}: ${n.join(" ")}`).join("\n")}`)
      .join("\n") + "\n";
  fs.writeFileSync(process.argv[2] + ".split", list);
  console.log(
    execFileSync("node", ["tools/refactor/split.mjs", process.argv[2] + ".split"], {
      encoding: "utf8",
    })
      .split("\n")
      .filter((l) => !/look at/.test(l))
      .join("\n"),
  );
}
