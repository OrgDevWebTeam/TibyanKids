// The notes on top of functions.
//   node notes.mjs missing <folder>    functions without one, with the start of their code
//   node notes.mjs long <folder>       notes over one line
//   node notes.mjs apply <file>        puts them in: lines "path" then "name: the note"
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import ts from "typescript";

const [command, target] = process.argv.slice(2);
const kinds = { x: 4, s: 3 };
function functionsOf(file) {
  const text = fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  const kind = file.endsWith(".js") || file.endsWith(".mjs") ? 1 : kinds[file.at(-1)];
  const source = ts.createSourceFile(file, text, 99, true, kind);
  const found = [];
  for (const s of source.statements) {
    let name = null;
    if (ts.isFunctionDeclaration(s) && s.body) name = s.name?.text ?? "default";
    else if (ts.isVariableStatement(s)) {
      const d = s.declarationList.declarations[0];
      let init = d.initializer;
      while (
        init &&
        ts.isCallExpression(init) &&
        init.arguments[0] &&
        /^(memo|forwardRef)/.test(init.expression.getText())
      )
        init = init.arguments[0];
      if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)))
        name = d.name.getText();
    }
    if (!name) continue;
    const comments = (ts.getLeadingCommentRanges(text, s.getFullStart()) ?? []).filter(
      (c, i) => i > 0 || c.pos > 0 || s !== source.statements[0],
    );
    // Only a comment that touches the function is its note
    let from = s.getStart();
    const notes = [];
    for (const c of [...comments].reverse()) {
      if (/\n\s*\n/.test(text.slice(c.end, from)) || /eslint|@ts-/.test(text.slice(c.pos, c.end)))
        break;
      notes.unshift(c);
      from = c.pos;
    }
    const body = ts.isFunctionDeclaration(s)
      ? s.body
      : s.declarationList.declarations[0].initializer.body;
    const inside = body && ts.isBlock(body) ? body.getStart() + 1 : null;
    found.push({
      inside,
      name,
      s,
      start: s.getStart(),
      from,
      note: notes.length ? text.slice(from, s.getStart()).trim() : "",
    });
  }
  return { text, found };
}
const list = () =>
  execFileSync("git", ["ls-files", "-co", "--exclude-standard", target], {
    encoding: "utf8",
    maxBuffer: 1e9,
  })
    .split("\n")
    .filter(
      (f) => /\.(js|mjs|ts|tsx)$/.test(f) && !/\.(test|spec|d)\./.test(f) && fs.existsSync(f),
    );
if (command === "apply") {
  let file = null;
  const wanted = new Map();
  for (const line of fs.readFileSync(target, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (/^\S+\.(js|mjs|ts|tsx)$/.test(line)) {
      file = line
        .replace(/^A\//, "apps/api/src/")
        .replace(/^F\//, "apps/api/src/features/")
        .replace(/^W\//, "apps/web/src/");
      wanted.set(file, wanted.get(file) ?? new Map());
      continue;
    }
    const at = line.indexOf(":");
    wanted.get(file).set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  let count = 0;
  for (const [path, notes] of wanted) {
    if (!fs.existsSync(path)) {
      console.log("no file", path);
      continue;
    }
    let { text, found } = functionsOf(path);
    for (const name of notes.keys())
      if (!found.some((f) => f.name === name)) console.log("no function", path, name);
    for (const f of found.reverse()) {
      if (!notes.has(f.name)) continue;
      const [top, why] = notes.get(f.name).split(" || ");
      const note = `/** ${top} */`;
      if (why && !f.inside) console.log("no body for the reason", path, f.name);
      if (why && f.inside) text = text.slice(0, f.inside) + "\n  // " + why + text.slice(f.inside);
      if (why?.length > 105) console.log("long reason", why.length, path, f.name);
      if (note.length > 110) console.log("long", note.length, path, f.name);
      // A file's own note at the very top stays there
      text = text.slice(0, f.from) + note + "\n" + text.slice(f.start);
      count += 1;
    }
    fs.writeFileSync(path, text);
  }
  console.log(`${count} notes`);
} else {
  for (const file of list()) {
    const { found } = functionsOf(file);
    const chosen = found.filter((f) =>
      command === "missing" ? !f.note : f.note.split("\n").length > 1,
    );
    if (!chosen.length) continue;
    console.log(
      "\n" +
        file
          .replace("apps/api/src/features/", "F/")
          .replace("apps/api/src/", "A/")
          .replace("apps/web/src/", "W/"),
    );
    for (const f of chosen) {
      if (command === "long") {
        console.log(
          `${f.name}: ${f.note.replace(/\s*\n\s*(\/\/|\*\/?)?\s*/g, " ").replace(/^(\/\*\*|\/\/)\s*/, "")}`,
        );
        continue;
      }
      const code = f.s
        .getText()
        .replace(/\s+/g, " ")
        .replace(/^export /, "")
        .replace(/^(default )?(async )?function \w+/, (m) => (m.includes("async") ? "async" : ""))
        .replace(/^const \w+ = /, "");
      console.log(`${f.name}: ${code.slice(0, Number(process.env.SIZE ?? 170))}`);
    }
  }
}
