// The first sentences of each listed comment that fit one line: node first.mjs <list> [hand-written] > news
import fs from "node:fs";
const [list, hand] = process.argv.slice(2);
const own = new Map();
if (hand)
  for (const l of fs.readFileSync(hand, "utf8").split(/\r?\n/)) {
    const m = /^(\d+): ?(.*)$/.exec(l);
    if (m) own.set(+m[1], m[2]);
  }
const MAX = 108,
  need = [];
for (const l of fs.readFileSync(list, "utf8").split("\n")) {
  const m = /^(\d+): (.*)$/.exec(l);
  if (!m) continue;
  const n = +m[1];
  if (own.has(n)) {
    if (own.get(n) !== "=") console.log(`${n}: ${own.get(n)}`);
    continue;
  }
  if (/eslint-disable|@ts-|TODO|@returns/.test(m[2])) continue;
  let t = m[2].replace(/\s+/g, " ");
  const parts = (x) => x.split(/(?<=[.!?]["”)]?) (?=[A-Z"“(`/])/);
  let p = parts(t);
  if (p[0].length > MAX) p = parts(p[0].replace(/ \((?:[^()]|\([^()]*\))*\)/g, ""));
  let out = p[0];
  for (const s of p.slice(1)) {
    if ((out + " " + s).length > MAX) break;
    out += " " + s;
  }
  if (out.length > MAX) {
    need.push(n);
    continue;
  }
  console.log(`${n}: ${out}`);
}
console.error(need.length + " need a hand: " + need.join(" "));
