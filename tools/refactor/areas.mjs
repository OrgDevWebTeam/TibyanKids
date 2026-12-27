// Which areas of the website use each file: node areas.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const p = path.posix,
  root = "apps/web/src";
const files = execFileSync("git", ["ls-files", root], { encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.(ts|tsx|css|json)$/.test(f));
const all = new Set(files);
const find = (from, a) => {
  const b = a.startsWith("@/") ? p.join(root, a.slice(2)) : p.join(p.dirname(from), a);
  return ["", ".ts", ".tsx", "/index.ts"].map((e) => b + e).find((f) => all.has(f));
};
const imports = new Map(
  files.map((f) => [
    f,
    [...fs.readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*"((?:\.{1,2}|@)\/[^"]+)"/g)]
      .map((m) => find(f, m[1].split("?")[0]))
      .filter(Boolean),
  ]),
);
const areaOf = (f) => {
  const s = f.slice(root.length + 1);
  if (s.startsWith("pages/admin/") || s.startsWith("features/admin/")) return "admin";
  if (s.startsWith("pages/content-admin/") || s.startsWith("features/content-admin/"))
    return "content";
  if (s.startsWith("pages/review/")) return "review";
  if (s.startsWith("pages/teacher/") || s.startsWith("features/teacher/")) return "teacher";
  if (s.startsWith("pages/dashboard/")) return "parent";
  if (s.startsWith("pages/landing")) return "landing";
  if (/^pages\/(auth-page|child-login|terms-page)/.test(s)) return "sign-in";
  if (/^pages\/(dev|error|global-error|loading|not-found|maintenance|stop-news)/.test(s))
    return "app";
  if (
    /^pages\/(home|lesson|arabic)|^pages\/(today|placement|pet|quran|faith|manners|story|streak|learning)/.test(
      s,
    )
  )
    return "child";
  return null;
};
const users = new Map(files.map((f) => [f, new Set()]));
for (const f of files) {
  const a = areaOf(f);
  if (!a || /\.test\./.test(f)) continue;
  const seen = new Set(),
    todo = [f];
  while (todo.length) {
    const x = todo.pop();
    if (seen.has(x)) continue;
    seen.add(x);
    if (areaOf(x) !== null && areaOf(x) !== a) {
      users.get(x).add(a);
      continue;
    }
    users.get(x).add(a);
    todo.push(...imports.get(x));
  }
}
const router = new Set(
  [...fs.readFileSync(root + "/router.tsx", "utf8").matchAll(/import\("@\/([^"]+)"/g)].map(
    (m) => root + "/" + m[1] + ".tsx",
  ),
);
export { files, imports, areaOf, users, root, router };
if (process.argv[1].endsWith("areas.mjs"))
  for (const f of files) {
    const own = areaOf(f),
      u = [...users.get(f)];
    if (/\.test\./.test(f) || (own && u.every((x) => x === own))) continue;
    console.log(
      f.slice(root.length + 1),
      own ? `[${own}]` : "",
      "<-",
      u.filter((x) => x !== own).join(","),
    );
  }
