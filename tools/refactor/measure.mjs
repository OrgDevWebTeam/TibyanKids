// Lists what to simplify: long files, long functions, functions without a note, unused exports.
//   node tools/refactor/measure.mjs <folder> [details]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import ts from "typescript";
const [folder, details] = process.argv.slice(2);
const list = (...a) =>
  execFileSync("git", ["ls-files", "-co", "--exclude-standard", ...a], { encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(js|mjs|ts|tsx)$/.test(f) && fs.existsSync(f));
const files = list(folder).filter((f) => !/\.test\.|\.spec\.|\.d\.ts/.test(f));
const longFiles = [],
  longFunctions = [],
  noNote = [],
  longNotes = [],
  exported = [];
let functions = 0;
const words = new Map();
for (const f of list("apps", "packages"))
  for (const w of new Set(fs.readFileSync(f, "utf8").match(/[\w$]+/g)))
    words.set(w, (words.get(w) ?? 0) + 1);
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("tsx")
      ? ts.ScriptKind.TSX
      : file.endsWith("ts")
        ? ts.ScriptKind.TS
        : ts.ScriptKind.JSX,
  );
  const lines = text.split("\n").length;
  if (lines > 300) longFiles.push([lines, file]);
  const line = (p) => source.getLineAndCharacterOfPosition(p).line + 1;
  const visit = (node, depth) => {
    const isFn =
      ts.isFunctionDeclaration(node) ||
      ts.isArrowFunction(node) ||
      ts.isFunctionExpression(node) ||
      ts.isMethodDeclaration(node);
    if (isFn && node.body) {
      const holder =
        ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)
          ? node
          : ts.isVariableDeclaration(node.parent)
            ? node.parent.parent.parent
            : null;
      const name = node.name?.getText() ?? (holder ? node.parent.name.getText() : null);
      const size = line(node.end) - line(node.getStart()) + 1;
      if (name) {
        functions += 1;
        const top = holder?.parent === source;
        const notes = (top && ts.getLeadingCommentRanges(text, holder.getFullStart())) || [];
        if (top && !notes.length) noNote.push([file, line(holder.getStart()), name, size]);
        for (const n of notes) {
          const c = text.slice(n.pos, n.end).split("\n").length;
          if (c > 1) longNotes.push([c, file, name]);
        }
        if (size > 60) longFunctions.push([size, `${file}:${line(node.getStart())} ${name}`]);
      } else if (size > 60 && depth === 0)
        longFunctions.push([size, `${file}:${line(node.getStart())} (no name)`]);
      ts.forEachChild(node, (c) => visit(c, depth + 1));
      return;
    }
    ts.forEachChild(node, (c) => visit(c, depth));
  };
  visit(source, 0);
  for (const s of source.statements) {
    if (
      !s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ||
      s.modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
    )
      continue;
    const names = s.declarationList
      ? s.declarationList.declarations.map((d) => d.name.getText())
      : [s.name?.getText()];
    for (const n of names)
      if (n && (words.get(n) ?? 0) < 2)
        exported.push(
          `${file} ${n} ${text.split(new RegExp(`\\b${n.replace("$", "\\$")}\\b`)).length - 1}`,
        );
  }
}
console.log(
  `${files.length} files, ${functions} named functions; ${longFiles.length} files over 300 lines, ${longFunctions.length} functions over 60, ${noNote.length} top functions without a note, ${longNotes.length} notes over 1 line, ${exported.length} exports used in one file only`,
);
const show = {
  files: longFiles,
  functions: longFunctions,
  notes: noNote,
  longnotes: longNotes,
  exports: exported,
}[details];
if (show)
  for (const item of show.sort((a, b) =>
    Array.isArray(a) && typeof a[0] === "number" ? b[0] - a[0] : 0,
  ))
    console.log(Array.isArray(item) ? item.join(" ") : item);
