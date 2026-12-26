// Packs the staging server for a USB drive: node infra/staging/pack.mjs [folder]
// The default folder is staging-bundle/ (not in git). Nothing secret is packed: the server makes its
// own keys (setup.sh). Needs Docker running. docs/DEPLOYMENT.md, "Staging from a USB drive".
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const out = path.resolve(process.argv[2] ?? path.join(repo, "staging-bundle"));
const PLATFORM = "linux/amd64";
const API = "tibyan-api:staging";

const run = (command, args, options = {}) =>
  execFileSync(command, args, { cwd: repo, stdio: "inherit", ...options });
const read = (command, args) => String(execFileSync(command, args, { cwd: repo })).trim();
const stop = (message) => {
  console.error(`STOPPED: ${message}`);
  process.exit(1);
};

// Only an earlier bundle, or an empty folder, is ever emptied
if (fs.existsSync(out) && fs.readdirSync(out).length > 0) {
  if (!fs.existsSync(path.join(out, "SHA256SUMS"))) stop(`${out} is not empty and not a bundle`);
  fs.rmSync(out, { recursive: true });
}
fs.mkdirSync(out, { recursive: true });

const SKIP = new Set(["node_modules", ".venv", "__pycache__", ".pytest_cache", "tests"]);
const copy = (from, to) =>
  fs.cpSync(path.join(repo, from), path.join(out, to), {
    recursive: true,
    filter: (file) => {
      const name = path.basename(file);
      return !SKIP.has(name) && !(name.startsWith(".env") && name !== ".env.example");
    },
  });

console.log("== The website");
// Empty: the API is on the same address, and an admin sets the Google client id in Settings
run("pnpm", ["--filter", "@tibyan/web", "build"], {
  shell: true,
  env: { ...process.env, VITE_API_BASE_URL: "", VITE_GOOGLE_CLIENT_ID: "" },
});
copy("apps/web/dist", "web");

console.log("== The API");
run("docker", ["build", "--platform", PLATFORM, "-f", "apps/api/Dockerfile", "-t", API, "."]);
const PRIVATE =
  "find /app -not -path '*/node_modules/*' \\( -name '.env*' -o -name 'private-*' -o -name uploads \\)" +
  " -not -name .env.example";
const found = read("docker", ["run", "--rm", "--entrypoint", "sh", API, "-c", PRIVATE]);
if (found) stop(`private files are in the image:\n${found}`);

run("docker", ["pull", "--platform", PLATFORM, "caddy:2"]);
console.log("== Saving the images");
run("docker", ["save", "-o", path.join(out, "images.tar"), API, "caddy:2"]);

console.log("== The other files");
for (const name of ["compose.yml", "Caddyfile", "setup.sh", "setup-ai.sh", "README.md"]) {
  // A Windows line ending would break them on the server
  const text = fs.readFileSync(path.join(here, name), "utf8").replaceAll("\r\n", "\n");
  fs.writeFileSync(path.join(out, name), text);
}
for (const name of ["reference-recitation", "arabic-letters-audio"]) {
  if (!fs.existsSync(path.join(repo, "datasets", name))) stop(`datasets/${name} is missing`);
  copy(`datasets/${name}`, `datasets/${name}`);
}
copy("packages/contracts/data", "reference");
for (const name of ["ai", "voice", "translate"]) copy(`services/${name}`, `services/${name}`);

const changed = read("git", ["status", "--porcelain"]) ? ", with changes not committed" : "";
const commit = read("git", ["rev-parse", "HEAD"]);
fs.writeFileSync(path.join(out, "VERSION"), `${commit}${changed}\n${new Date().toISOString()}\n`);

console.log("== Checksums");
const files = fs
  .readdirSync(out, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.join(entry.parentPath, entry.name));
let bytes = 0;
const sums = [];
for (const file of files) {
  const hash = createHash("sha256");
  for await (const part of fs.createReadStream(file)) {
    hash.update(part);
    bytes += part.length;
  }
  sums.push(`${hash.digest("hex")}  ./${path.relative(out, file).replaceAll("\\", "/")}`);
}
fs.writeFileSync(path.join(out, "SHA256SUMS"), sums.join("\n") + "\n");
console.log(
  `\nReady: ${out} (${(bytes / 1024 ** 3).toFixed(1)} GB). Copy this folder to the USB drive.`,
);
