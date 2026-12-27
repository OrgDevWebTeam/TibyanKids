// The declarations of files, with their lines and which others they use: node outline.mjs <file> …
import fs from "node:fs";
import ts from "typescript";
for (const file of process.argv.slice(2)) {
  const text = fs.readFileSync(file, "utf8");
  const s = ts.createSourceFile(
    file,
    text,
    99,
    true,
    file.endsWith("x") ? 4 : file.endsWith("ts") ? 3 : 1,
  );
  const names = (n) =>
    ts.isVariableStatement(n)
      ? n.declarationList.declarations.map((d) => d.name.getText())
      : n.name
        ? [n.name.text]
        : [];
  const all = new Set(s.statements.filter((n) => !ts.isImportDeclaration(n)).flatMap(names));
  console.log(`\n${file} ${text.split("\n").length}`);
  for (const n of s.statements) {
    if (ts.isImportDeclaration(n)) continue;
    const words = new Set(n.getText().match(/[\w$]+/g));
    const own = names(n);
    const size =
      s.getLineAndCharacterOfPosition(n.end).line -
      s.getLineAndCharacterOfPosition(n.getStart()).line +
      1;
    const out = n.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ? "*" : "";
    console.log(
      `${out}${own.join(",") || ts.SyntaxKind[n.kind]} ${size}: ${[...all].filter((x) => words.has(x) && !own.includes(x)).join(" ")}`,
    );
  }
}
