// The files the docs and comments name that do not exist
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);
const all = new Set(files),
  names = new Set(files.map((f) => path.basename(f)));
const roots = [
  "",
  "apps/api/",
  "apps/web/",
  "apps/api/src/",
  "apps/web/src/",
  "services/ai/",
  "services/voice/",
  "services/translate/",
  "packages/contracts/",
  "packages/ui/",
];
for (const f of files.filter(
  (f) =>
    /\.(md|js|mjs|ts|tsx|py|yml|css|sh)$/.test(f) &&
    !/archive|tools\/refactor/.test(f) &&
    fs.existsSync(f),
)) {
  const text = fs.readFileSync(f, "utf8"),
    seen = new Set();
  for (const m of text.matchAll(
    /(?<![\w/.@-])((?:[\w.@-]+\/)*[\w.-]+\.(?:jsx?|mjs|tsx?|py|md|yml|css))(?![\w/])/g,
  )) {
    const p = m[1];
    if (
      seen.has(p) ||
      p.startsWith("./") ||
      p.startsWith("..") ||
      /^\d|^(index|Node|next)\b/i.test(p)
    )
      continue;
    seen.add(p);
    const ok = p.includes("/")
      ? roots.some((r) => all.has(r + p)) ||
        files.some((x) => x.endsWith("/" + p)) ||
        all.has(path.posix.join(path.posix.dirname(f), p))
      : names.has(p);
    if (!ok) console.log(`${f}:${text.slice(0, m.index).split("\n").length} ${p}`);
  }
}
