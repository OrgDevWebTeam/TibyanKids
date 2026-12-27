// Moves files and updates every import and mention of them:
//   node tools/refactor/move.mjs <map.txt>
// A map line is "from-folder > to-folder: name name …" (or "name=newname"). "tests" lines work the same.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..").replaceAll("\\", "/");
const CODE = /\.(js|mjs|ts|tsx|css)$/;
const TEXT =
  /\.(js|mjs|ts|tsx|css|md|dbml|py|yml|json|html|sh|conf|toml|example)$|Dockerfile$|ignore$/;
const posix = path.posix;
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1e9 });

/** Reads the map: old path to new path, from the root. */
function readMap(file) {
  const moves = new Map();
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [folders, names] = [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1)];
    const [from, to] = folders.split(">").map((part) => part.trim());
    for (const entry of names.trim().split(/\s+/)) {
      const [name, newName = name] = entry.split("=");
      const old = posix.join(from, name);
      if (!fs.existsSync(posix.join(ROOT, old))) throw new Error(`not found: ${old}`);
      if (moves.has(old)) throw new Error(`twice: ${old}`);
      moves.set(old, posix.join(to, newName));
    }
  }
  const targets = [...moves.values()];
  const double = targets.filter((target, at) => targets.indexOf(target) !== at);
  if (double.length) throw new Error(`same target: ${double}`);
  return moves;
}

const moves = readMap(process.argv[2]);
const tracked = git("ls-files", "-z").split("\0").filter(Boolean);
const all = new Set([...tracked, ...moves.keys()]);
const place = (file) => moves.get(file) ?? file;
const ENDINGS = ["", ".ts", ".tsx", ".js", ".mjs", ".css", "/index.ts", "/index.tsx", "/index.js"];

/** The file an import points to, or undefined. */
function resolveImport(from, wanted) {
  const [address] = wanted.split("?");
  const base = address.startsWith("@/")
    ? posix.join("apps/web/src", address.slice(2))
    : posix.join(posix.dirname(from), address);
  return ENDINGS.map((ending) => base + ending).find((file) => all.has(file));
}

/** The same import, written from the new place to the new place. */
function newImport(from, wanted) {
  const target = resolveImport(from, wanted);
  if (!target) return wanted;
  const [address] = wanted.split("?");
  const query = wanted.slice(address.length);
  const newTarget = place(target);
  if (newTarget === target && (address.startsWith("@/") || place(from) === from)) return wanted;
  const hasEnding = target.endsWith(address.slice(address.lastIndexOf("/") + 1));
  let result = newTarget;
  if (!hasEnding) result = result.replace(/(\/index)?\.(ts|tsx|js|mjs|css)$/, "");
  const sameFolder = posix.dirname(newTarget) === posix.dirname(place(from));
  if (from.startsWith("apps/web/src/") && newTarget.startsWith("apps/web/src/") && !sameFolder) {
    return "@/" + result.slice("apps/web/src/".length) + query;
  }
  const relative = posix.relative(posix.dirname(place(from)), result);
  return (relative.startsWith(".") ? relative : `./${relative}`) + query;
}

const IMPORT =
  /((?:from|import|url|mock|doMock|unmock|importActual|importOriginal|URL)\s*(?:<[^>(]*>)?\s*\(?\s*)(["'])((?:\.{1,2}|@)\/[^"'\n]*)\2/g;
const mentions = [...moves].sort((a, b) => b[0].length - a[0].length);
const byName = new Map();
for (const [old, now] of mentions) {
  for (const short of [old, old.replace(/^apps\/(api|web)\//, "")]) {
    const newShort = short === old ? now : now.replace(/^apps\/(api|web)\//, "");
    if (!byName.has(short)) byName.set(short, newShort);
  }
}
const MENTION = /(?:apps\/(?:api|web)\/)?(?:src|tests|e2e)\/[\w./\-[\]]+\.\w+/g;
let changed = 0;
for (const file of tracked) {
  if (!TEXT.test(file) || file.startsWith("tools/refactor") || file === "pnpm-lock.yaml") continue;
  const full = posix.join(ROOT, file);
  if (!fs.existsSync(full)) continue;
  const before = fs.readFileSync(full, "utf8");
  let text = before;
  if (CODE.test(file)) {
    text = text.replace(
      IMPORT,
      (_, start, quote, wanted) => start + quote + newImport(file, wanted) + quote,
    );
  }
  text = text.replace(MENTION, (name, at) => {
    const previous = text[at - 1] ?? "";
    // "../../src/…" is an import or a link, not a mention
    if (/[\w@-]/.test(previous) || text.slice(at - 3, at) === "../") return name;
    const web = !name.startsWith("apps/") && file.startsWith("apps/web/");
    const known = web ? moves.has(`apps/web/${name}`) && byName.get(name) : byName.get(name);
    return known || name;
  });
  if (text !== before) {
    fs.writeFileSync(full, text);
    changed += 1;
  }
}
for (const [old, now] of moves) {
  fs.mkdirSync(posix.dirname(posix.join(ROOT, now)), { recursive: true });
  fs.renameSync(posix.join(ROOT, old), posix.join(ROOT, now));
}
console.log(`${moves.size} files moved, ${changed} files updated`);
