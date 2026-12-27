// Compares the pictures of two browser test runs (apps/web/playwright.screenshots.config.ts):
//   node tools/refactor/screenshots.mjs before after
// Several old runs (before,repeat,repeat2): a page changed only when it matches none of them
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const sharp = createRequire(path.join(ROOT, "apps/api/package.json"))("sharp");
const folder = (name) => path.join(ROOT, "backups/refactor", name);
const befores = process.argv[2].split(",").map(folder);
const after = folder(process.argv[3]);
// A pixel counts as different when a colour moved by more than this (0 to 255)
const COLOUR_STEP = 24;
// Clocks and moving stars change a few pixels: below this share the pages count as the same
const SHARE = 0.002;

/** The pictures of a run, by the name of their test. */
function picturesIn(folder) {
  const files = fs.readdirSync(folder, { recursive: true });
  return files.filter((file) => file.endsWith(".png")).sort();
}

/** The share of pixels that differ, or 1 when the sizes differ. */
async function difference(first, second) {
  const [a, b] = await Promise.all(
    [first, second].map((file) =>
      sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    ),
  );
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) return 1;
  let different = 0;
  for (let i = 0; i < a.data.length; i += 3) {
    const step = Math.max(
      Math.abs(a.data[i] - b.data[i]),
      Math.abs(a.data[i + 1] - b.data[i + 1]),
      Math.abs(a.data[i + 2] - b.data[i + 2]),
    );
    if (step > COLOUR_STEP) different += 1;
  }
  return different / (a.data.length / 3);
}

const old = picturesIn(befores[0]);
const now = new Set(picturesIn(after));
const missing = old.filter((name) => !now.has(name));
const changed = [];
/** The smallest difference between a new picture and the old ones. */
async function closest(name) {
  let best = 1;
  for (const before of befores) {
    const file = path.join(before, name);
    if (best > SHARE && fs.existsSync(file))
      best = Math.min(best, await difference(file, path.join(after, name)));
  }
  return best;
}
const both = old.filter((picture) => now.has(picture));
await Promise.all(
  Array.from({ length: 8 }, async () => {
    while (both.length) {
      const name = both.pop();
      const share = await closest(name);
      if (share > SHARE) changed.push({ name, share });
    }
  }),
);
changed.sort((a, b) => b.share - a.share);
console.log(`${old.length} pictures, ${missing.length} missing, ${changed.length} changed`);
for (const name of missing) console.log(`missing ${name}`);
for (const { name, share } of changed) console.log(`${(share * 100).toFixed(1)}% ${name}`);
