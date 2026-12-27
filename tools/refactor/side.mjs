// The old and the new picture of some pages, side by side: node side.mjs <old> <new> <out> <part of name>...
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
const R = path.resolve(import.meta.dirname, "../.."),
  sharp = createRequire(path.join(R, "apps/api/package.json"))("sharp");
const [a, b, out, ...parts] = process.argv.slice(2);
const d = (n) => path.join(R, "backups/refactor", n);
const names = fs.readdirSync(d(a), { recursive: true }).filter((f) => f.endsWith(".png"));
const rows = [];
for (const p of parts) {
  const n = names.find((x) => x.includes(p));
  for (const [i, r] of [a, b].entries())
    rows.push({
      input: await sharp(path.join(d(r), n))
        .resize(700, 420, { fit: "contain", background: "#888" })
        .toBuffer(),
      left: i * 710,
      top: (rows.length >> 1) * 430,
    });
}
await sharp({
  create: { width: 1410, height: (rows.length / 2) * 430, channels: 3, background: "#f0f" },
})
  .composite(rows)
  .png()
  .toFile(out);
