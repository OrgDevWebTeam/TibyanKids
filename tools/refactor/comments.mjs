// The comments that take several lines:  node comments.mjs list <folder>   |   apply <folder> <file with "number: new text">
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const [command, folder, given] = process.argv.slice(2);
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", folder], {
  encoding: "utf8",
})
  .split("\n")
  .filter((f) => /\.(js|mjs|ts|tsx|css)$/.test(f) && fs.existsSync(f));
const news = new Map();
if (given)
  for (const l of fs.readFileSync(given, "utf8").split(/\r?\n/)) {
    const m = /^(\d+): ?(.*)$/.exec(l);
    if (m) news.set(+m[1], m[2]);
    else if (l) console.log("bad", l);
  }
let number = 0;
for (const file of files) {
  const lines = fs.readFileSync(file, "utf8").split("\n");
  const found = [];
  let start = -1,
    open = null;
  const end = (i) => {
    if (start >= 0 && i - start > 1) found.push([start, i]);
    start = -1;
  };
  for (let i = 0; i <= lines.length; i++) {
    const t = (lines[i] ?? "").trim();
    if (open) {
      if (t.includes("*/")) {
        open = null;
        end(i + 1);
      }
      continue;
    }
    if (/^(\/\*|\{\/\*)/.test(t)) {
      end(i);
      start = i;
      if (!t.includes("*/")) open = true;
      else start = -1;
      continue;
    }
    if (t.startsWith("//")) {
      if (start < 0) start = i;
    } else end(i);
  }
  const changes = [];
  if (command === "list" && found.length) console.log("# " + file.replace(folder + "/", ""));
  for (const [a, b] of found) {
    number++;
    const text = lines
      .slice(a, b)
      .map((x) =>
        x
          .trim()
          .replace(/^(\/\/|\{?\/\*\*?|\*(?!\/))\s?/, "")
          .replace(/\s*\*\/\}?$/, ""),
      )
      .filter(Boolean)
      .join(" ");
    if (command === "list") {
      console.log(`${number}: ${text}`);
      continue;
    }
    if (!news.has(number)) continue;
    const first = lines[a].trim(),
      pad = /^\s*/.exec(lines[a])[0],
      to = news.get(number);
    const made = !to
      ? []
      : [
          pad +
            (first.startsWith("//")
              ? "// " + to
              : first.startsWith("{/*")
                ? `{/* ${to} */}`
                : first.startsWith("/**")
                  ? `/** ${to} */`
                  : `/* ${to} */`),
        ];
    if (made[0]?.length > 120) console.log("long", number, made[0].length);
    changes.push([a, b, made]);
  }
  for (const [a, b, made] of changes.reverse()) lines.splice(a, b - a, ...made);
  if (changes.length) fs.writeFileSync(file, lines.join("\n"));
}
