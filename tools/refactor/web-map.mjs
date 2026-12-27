// Writes the website's map for move.mjs: a file only one area uses goes to that area, others to shared/
import fs from "node:fs";
import path from "node:path";
import { areaOf, files, imports, root, router, users } from "./areas.mjs";
const p = path.posix;
const APP =
  /^(components\/(access-denied|area-shell|child-mode-bar|language-switcher|locale-layout|offline-banner|route-announcer|site-header)|main|router|styles|register-service-worker|i18n\/(shell|visitor))/;
const TOPICS = {
  arabic: "arabic",
  home: "home",
  lesson: "lesson",
  placement: "placement",
  story: "lesson",
  subscription: "subscription",
  sessions: "sessions",
  streak: "home",
  landing: "",
};
const homeOf = (f) => {
  const s = f.slice(root.length + 1);
  if (/^i18n\//.test(s)) return "shared/i18n" + p.dirname(s).slice(4);
  if (/^lib\/session\//.test(s)) return "shared/session";
  if (/^lib\/api\//.test(s)) return "shared/api";
  if (/^(main|router|styles|register)/.test(s)) return "app";
  if (/^lib\//.test(s)) return /^lib\/use-/.test(s) ? "shared/hooks" : "shared/utils";
  if (/^pages\/dev\//.test(s)) return "app/dev";
  if (APP.test(s)) return "app/components";
  if (/^components\//.test(s)) return s.endsWith(".tsx") ? "shared/components" : "shared/utils";
  const u = [...users.get(f)];
  let area = areaOf(f) ?? (u.length === 1 ? u[0] : "shared");
  const base = area === "shared" ? "shared" : area === "app" ? "app" : `features/${area}`;
  if (router.has(f)) return `${base}/pages`;
  const name = p.basename(f);
  if (name.endsWith(".css")) return null;
  if (/-api\.ts$/.test(name) || name === "google-identity.ts") return `${base}/api`;
  if (/^use-/.test(name)) return `${base}/hooks`;
  if (name.endsWith(".tsx")) {
    const topic = TOPICS[p.basename(p.dirname(f))] ?? "";
    return `${base}/components${topic && area !== "shared" ? "/" + topic : ""}`;
  }
  return `${base}/utils`;
};
const place = new Map();
for (const f of files.filter((f) => !/\.test\./.test(f))) place.set(f, homeOf(f));
// A css file goes with the first screen that uses it
for (const [f, to] of place)
  if (to === null) {
    const by = files.filter((x) => imports.get(x).includes(f) && place.get(x));
    const homes = [...new Set(by.map((x) => place.get(x)))];
    const areas = new Set(homes.map((h) => h.split("/").slice(0, 2).join("/")));
    if (homes.length === 1) place.set(f, homes[0]);
    else
      place.set(
        f,
        (areas.size === 1 && homes[0].startsWith("features") ? [...areas][0] : "shared") +
          "/styles",
      );
  }
for (const t of files.filter((f) => /\.test\./.test(f))) {
  const base = t.replace(/\.test\.tsx?$/, "");
  const src = [".ts", ".tsx"].map((e) => base + e).find((x) => place.has(x));
  const other = imports.get(t).filter((x) => x.startsWith(root));
  if (src) place.set(t, place.get(src));
  else {
    place.set(t, place.get(other[0]));
    console.error(
      "test",
      t.slice(root.length + 1),
      "->",
      place.get(t),
      other.map((o) => p.basename(o)).join(" "),
    );
  }
}
const lines = new Map();
for (const [f, to] of place) {
  const key = `${p.dirname(f)} > ${root}/${to}`;
  if (p.dirname(f) === `${root}/${to}`) continue;
  lines.set(key, [...(lines.get(key) ?? []), p.basename(f)]);
}
fs.writeFileSync(
  "tools/refactor/web-map.txt",
  [...lines]
    .sort((a, b) => (a[0].split(" > ")[1] < b[0].split(" > ")[1] ? -1 : 1))
    .map(([k, v]) => `${k}: ${v.join(" ")}`)
    .join("\n") + "\n",
);
const count = new Map();
for (const to of place.values()) count.set(to, (count.get(to) ?? 0) + 1);
for (const [k, n] of [...count].sort()) console.log(n, k);
