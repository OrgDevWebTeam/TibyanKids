// What is inside a long component: its statements, and its blocks of JSX.  node tree.mjs <min lines> file:Component …
import fs from "node:fs";
import ts from "typescript";
const min = Number(process.argv[2]);
for (const arg of process.argv.slice(3)) {
  const [short, name] = arg.split(":");
  const file = "apps/web/src/" + short;
  const s = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), 99, true, 4);
  const line = (p) => s.getLineAndCharacterOfPosition(p).line + 1;
  const span = (n) => [line(n.getStart()), line(n.end)];
  const f = s.statements.find((x) => ts.isFunctionDeclaration(x) && x.name?.text === name);
  if (!f) {
    console.log("no", arg);
    continue;
  }
  console.log(
    `\n## ${short}:${name} ${span(f).join("-")} (${f.parameters.map((p) => p.name.getText().replace(/\s+/g, " ")).join(", ")})`,
  );
  const isTag = (n) => ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n);
  const show = (n, depth) => {
    if (isTag(n)) {
      const [a, b] = span(n);
      if (b - a + 1 >= min) {
        const open = ts.isJsxElement(n) ? n.openingElement : n;
        const tag = ts.isJsxFragment(n) ? "<>" : open.tagName.getText();
        const words = [
          ...new Set(
            [...n.getText().matchAll(/\b(?:t|dict|text|words|labels)\.([\w.]+)/g)].map((m) => m[1]),
          ),
        ]
          .slice(0, 3)
          .join(" ");
        console.log(`${"  ".repeat(depth)}${a}-${b} ${tag} [${words}]`);
        depth += 1;
      }
    }
    ts.forEachChild(n, (c) => show(c, depth));
  };
  let small = [];
  const flush = () => {
    if (small.length) console.log("  " + small.join(" "));
    small = [];
  };
  for (const x of f.body.statements) {
    const [a, b] = span(x);
    const names = ts.isVariableStatement(x)
      ? x.declarationList.declarations.map((d) => d.name.getText().replace(/\s+/g, "")).join("+")
      : (x.name?.text ??
        (ts.isExpressionStatement(x)
          ? (x.expression.expression?.getText() ?? "")
          : ts.SyntaxKind[x.kind].replace("Statement", "")));
    if (b - a < 6 && !/</.test(x.getText().slice(0, 0))) {
      small.push(`${a}:${names}`);
      continue;
    }
    flush();
    console.log(`  ${a}-${b} ${names}`);
    show(x, 2);
  }
  flush();
}
