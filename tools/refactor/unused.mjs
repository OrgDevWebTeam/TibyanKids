// Takes unused names out of destructurings, imports and props (from eslint's own list), until none is left
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import ts from "typescript";
for (let round = 0; round < 5; round++) {
  let json;
  try {
    json = execFileSync("npx", ["eslint", "apps/web/src", "--quiet", "--fix", "-f", "json"], {
      encoding: "utf8",
      shell: true,
      maxBuffer: 1e9,
    });
  } catch (e) {
    json = e.stdout;
  }
  json = json.slice(json.indexOf("[{"));
  let count = 0;
  for (const file of JSON.parse(json)) {
    const hits = file.messages.filter((m) => m.ruleId === "@typescript-eslint/no-unused-vars");
    if (!hits.length) continue;
    let text = fs.readFileSync(file.filePath, "utf8");
    const s = ts.createSourceFile("x.tsx", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const cuts = [];
    const visit = (n) => {
      const at = ts.isIdentifier(n) && s.getLineAndCharacterOfPosition(n.getStart());
      if (at && hits.some((h) => h.line === at.line + 1 && h.column === at.character + 1)) {
        const e = n.parent;
        if (ts.isBindingElement(e) && ts.isObjectBindingPattern(e.parent)) {
          const list = e.parent.elements;
          if (list.length === 1) {
            const st = e.parent.parent.parent.parent;
            if (ts.isVariableStatement(st)) cuts.push([st.getFullStart(), st.end]);
          } else {
            let b = e.end;
            if (text[b] === ",") b++;
            cuts.push([e.getFullStart(), b]);
          }
        } else if (
          ts.isVariableDeclaration(e) &&
          ts.isVariableStatement(e.parent.parent) &&
          /^const \w+ = [\w.]+;$/.test(e.parent.parent.getText())
        )
          cuts.push([e.parent.parent.getFullStart(), e.parent.parent.end]);
        else console.log("by hand:", file.filePath.split("src")[1], at.line + 1, n.text);
      }
      ts.forEachChild(n, visit);
    };
    visit(s);
    cuts
      .sort((a, b) => b[0] - a[0])
      .forEach(([a, b]) => {
        text = text.slice(0, a) + text.slice(b);
        count++;
      });
    fs.writeFileSync(file.filePath, text);
  }
  if (!count) break;
}
