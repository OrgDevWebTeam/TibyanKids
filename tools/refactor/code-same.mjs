// node code-same.mjs [commit]   the changed files whose code, without its comments, is not the same as before
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import ts from "typescript";
const commit = process.argv[2] ?? "HEAD";
const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 1e9 });
const printer = ts.createPrinter({ removeComments: true });
const kinds = { ".tsx": 4, ".ts": 3 };
const plain = (file, text) =>
  printer
    .printFile(ts.createSourceFile(file, text, 99, false, kinds[/\.tsx?$/.exec(file)?.[0]] ?? 1))
    .replace(/\s+/g, " ")
    .replace(/\{\s*\}/g, "{}")
    .replace(/;? ?\}/g, "}");
let same = 0;
for (const file of git("diff", "--name-only", commit)
  .split("\n")
  .filter((f) => /\.(js|mjs|ts|tsx)$/.test(f))) {
  if (!fs.existsSync(file)) continue;
  let old;
  try {
    old = git("show", `${commit}:${file}`);
  } catch {
    continue;
  }
  if (plain(file, old) === plain(file, fs.readFileSync(file, "utf8"))) same += 1;
  else console.log("code changed:", file);
}
console.log(`${same} files with the same code`);
