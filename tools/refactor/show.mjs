// Prints declarations: node show.mjs file:name …
import fs from "node:fs";
import ts from "typescript";
for (const arg of process.argv.slice(2)) {
  const [file, name] = arg.split(":");
  const text = fs.readFileSync(file, "utf8");
  const s = ts.createSourceFile(
    file,
    text,
    99,
    true,
    file.endsWith("x") ? 4 : file.endsWith("ts") ? 3 : 1,
  );
  for (const n of s.statements) {
    const names = ts.isVariableStatement(n)
      ? n.declarationList.declarations.map((d) => d.name.getText())
      : [n.name?.text];
    if (names.includes(name))
      console.log(
        `\n=== ${file.replace("apps/api/src/", "").replace("apps/web/src/", "")}\n${text.slice(n.getFullStart(), n.end).trim()}`,
      );
  }
}
