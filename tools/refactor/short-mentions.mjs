// Updates mentions such as "utils/audit.js" that leave out src/:  node short-mentions.mjs <map.txt>
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const known = new Map();
for (const line of fs.readFileSync(process.argv[2], "utf8").split(/\r?\n/)) {
  if (!line.includes(">") || line.startsWith("#")) continue;
  const [folders, names] = [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1)];
  const [from, to] = folders.split(">").map((part) => part.trim());
  if (!from.includes("/src/")) continue;
  for (const entry of names.trim().split(/\s+/)) {
    const [name, now = name] = entry.split("=");
    known.set(`${from.split("/src/")[1]}/${name}`, `${to.split("/src/")[1]}/${now}`);
  }
}
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
  encoding: "utf8",
}).split("\n");
for (const file of files) {
  if (!/\.(js|ts|tsx|md|yml|py|dbml|example)$/.test(file) || file.startsWith("tools/")) continue;
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, "utf8");
  const next = text.replace(
    /(?<![\w./@-])[A-Za-z][\w-]*(?:\/[\w-]+)*\/[\w.-]+\.\w+/g,
    (m) => known.get(m) ?? m,
  );
  if (next !== text) {
    fs.writeFileSync(file, next);
    console.log(file);
  }
}
