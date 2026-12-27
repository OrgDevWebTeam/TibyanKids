// The declarations of each long file with their lines, on one line: node sizes.mjs <folder> <more than> <up to>
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import ts from "typescript";
const [folder, min, max] = process.argv.slice(2);
for (const f of execFileSync("git", ["ls-files", folder], { encoding: "utf8" })
  .split("\n")
  .filter((x) => /\.tsx?$/.test(x) && !/\.test\./.test(x))) {
  const text = fs.readFileSync(f, "utf8"),
    n = text.split("\n").length;
  if (n <= min || n > max) continue;
  const s = ts.createSourceFile(f, text, 99, true, f.endsWith("x") ? 4 : 3);
  const line = (p) => s.getLineAndCharacterOfPosition(p).line;
  const out = [];
  for (const d of s.statements) {
    if (ts.isImportDeclaration(d)) continue;
    const names = ts.isVariableStatement(d)
      ? d.declarationList.declarations.map((x) => x.name.getText())
      : [d.name?.text ?? "?"];
    const size = line(d.end) - line(d.getStart()) + 1;
    out.push(
      (d.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ? "*" : "") +
        names.join("+") +
        (ts.isTypeAliasDeclaration(d) ? "~" : "") +
        (size > 5 ? size : ""),
    );
  }
  console.log(`\n${f.replace("apps/web/src/", "")} ${n}\n${out.join(" ")}`);
}
