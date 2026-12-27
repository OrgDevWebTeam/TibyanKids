// Drops `export` from names only their own file uses (list: "file name count"); prints the ones nothing uses
import fs from "node:fs";
for (const l of fs.readFileSync(process.argv[2], "utf8").split("\n")) {
  const m = /^(\S+) (\S+) (\d+)$/.exec(l);
  if (!m) continue;
  const [, file, name, count] = m;
  let s = fs.readFileSync(file, "utf8");
  if (count === "1") {
    console.log("unused", file, name);
    continue;
  }
  const to = s.replace(
    new RegExp(
      `^export ((?:async )?(?:function|const|type|interface|class|let) ${name.replace("$", "\\$")}\\b)`,
      "m",
    ),
    "$1",
  );
  if (to === s) console.log("not found", file, name);
  else fs.writeFileSync(file, to);
}
