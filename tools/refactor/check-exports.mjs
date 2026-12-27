// Finds imports, also dynamic ones, of names their file does not have:  node check-exports.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "apps/api"], {
  encoding: "utf8",
})
  .split("\n")
  .filter((f) => /\.js$/.test(f) && fs.existsSync(f));
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const found = [
    ...text.matchAll(/import\s*(?:\w+\s*,\s*)?\{([^}]*)\}\s*from\s*"(\.[^"]+)"/g),
    ...text.matchAll(/(?:(?:const|let)\s*|\(\s*)\{([^}]*)\}\s*=\s*await\s+import\(\s*"(\.[^"]+)"/g),
  ];
  for (const [, name, address] of text.matchAll(/import \* as (\w+) from "(\.[^"]+)"/g)) {
    const used = [...text.matchAll(new RegExp(`\\b${name}\\.(\\w+)`, "g"))].map((m) => m[1]);
    if (used.length) found.push([null, used.join(","), address]);
  }
  for (const [, names, address] of found) {
    const target = path.join(path.dirname(file), address);
    if (!fs.existsSync(target)) {
      console.log(`${file}: no file ${address}`);
      continue;
    }
    const source = fs.readFileSync(target, "utf8");
    for (const part of names.split(",")) {
      const name = part
        .trim()
        .split(/\s+as\s+|:/)[0]
        .trim();
      if (!name) continue;
      const has =
        name === "default"
          ? /export default|as default/.test(source)
          : new RegExp(
              `export (async )?(function\\*?|const|let|class) ${name.replace("$", "\\$")}\\b|export \\{[^}]*\\b${name}\\b`,
            ).test(source) ||
            new RegExp(`export (const|let) [{\\[][^=]*\\b${name}\\b`).test(source);
      if (!has) console.log(`${file}: ${name} is not in ${address}`);
    }
  }
}
