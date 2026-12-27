// Lists what the refactor must not change: API routes, database models, page addresses, texts, files.
//   node tools/refactor/inventory.mjs save     writes baseline.json
//   node tools/refactor/inventory.mjs check    compares the code with baseline.json
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "../..");
const API = path.join(ROOT, "apps/api");
const WEB = path.join(ROOT, "apps/web");
const BASELINE = path.join(import.meta.dirname, "baseline.json");
const GUARDS = ["authenticate", "authorize", "loadFamily", "openChild", "validate", "photoUpload"];

/** The short fingerprint of a text or a file. */
function hash(content) {
  return createHash("sha256").update(content).digest("hex").slice(0, 16);
}

/** Every file below a folder. */
function filesIn(folder) {
  const entries = fs.readdirSync(folder, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
}

/** Remembers the address each router is mounted on, because Express 5 does not keep it. */
function rememberMounts(express) {
  const use = express.Router.prototype.use;
  express.Router.prototype.use = function (...args) {
    const before = this.stack.length;
    const result = use.apply(this, args);
    const mount = typeof args[0] === "function" ? "" : args[0];
    for (const layer of this.stack.slice(before)) layer.mount = mount;
    return result;
  };
}

/** One line for each route: the method, the address and its guards. */
function apiRoutes(router, prefix = "", guards = []) {
  const lines = [];
  const before = [...guards];
  for (const layer of router.stack) {
    if (layer.route) {
      for (const { method, name } of layer.route.stack) {
        lines.push(`${method.toUpperCase()} ${prefix}${layer.route.path} : ${name}`);
      }
    } else if (layer.handle.stack) {
      lines.push(...apiRoutes(layer.handle, prefix + layer.mount, before));
    } else {
      before.push(layer.name);
      lines.push(`USE ${prefix}${layer.mount} : ${layer.name}`);
    }
  }
  return lines;
}

/** The routes with their guards in order; other handler names may change in the refactor. */
function routeSummary(lines) {
  return lines.map((line) => {
    const [address, name] = line.split(" : ");
    return `${address} : ${GUARDS.includes(name) ? name : "handler"}`;
  });
}

/** Each database model's collection, fields and indexes. */
function databaseModels(mongoose) {
  const models = {};
  for (const name of mongoose.modelNames().sort()) {
    const { collection, schema } = mongoose.model(name);
    const fields = Object.entries(schema.paths).map(([field, type]) => {
      const { required, unique, enum: values, min, max, default: value } = type.options;
      const options = { required, unique, values, min, max, value };
      return `${field}: ${type.instance} ${hash(JSON.stringify(options, functionText))}`;
    });
    models[name] = {
      collection: collection.name,
      fields: fields.sort(),
      indexes: schema.indexes(),
    };
  }
  return models;
}

/** Functions become the word "function", so a rewritten one does not count as a change. */
function functionText(key, value) {
  if (typeof value === "function") return "function";
  return value instanceof RegExp ? String(value) : value;
}

/** Loads the API without starting it, and lists its routes and models. */
async function readApi() {
  Object.assign(process.env, {
    NODE_ENV: "development",
    DATABASE: "mongodb://x:<PASSWORD>@localhost/x",
    DATABASE_PASSWORD: "x",
    JWT_SECRET: "x".repeat(32),
    CLIENT_ORIGIN: "http://localhost:3000",
  });
  const require = createRequire(path.join(API, "package.json"));
  const express = require("express");
  rememberMounts(express);
  for (const file of filesIn(path.join(API, "src")).filter((f) => f.endsWith(".js"))) {
    if (path.basename(file) !== "server.js") await import(pathToFileURL(file));
  }
  const { default: app } = await import(pathToFileURL(path.join(API, "src/app.js")));
  const { default: mongoose } = await import(pathToFileURL(require.resolve("mongoose")));
  return { routes: routeSummary(apiRoutes(app.router)), models: databaseModels(mongoose) };
}

/** Every page address with its settings. */
function pageAddresses(routes, prefix = "") {
  return routes.flatMap((route) => {
    const address = route.path ? `${prefix}/${route.path}` : prefix;
    const parts = [address || "/", JSON.stringify(route.handle ?? {})];
    if (route.index) parts.push("index");
    if (route.lazy || route.Component || route.element) parts.push("page");
    if (route.loader) parts.push("loader");
    return [parts.join(" "), ...pageAddresses(route.children ?? [], address)];
  });
}

/** Loads the website's router with Vite, and lists the pages. */
async function readPages() {
  const require = createRequire(path.join(WEB, "package.json"));
  const { createServer } = await import(pathToFileURL(require.resolve("vite")));
  const vite = await createServer({
    root: WEB,
    configFile: path.join(WEB, "vite.config.ts"),
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
    logLevel: "error",
  });
  const file = filesIn(path.join(WEB, "src")).find((f) => path.basename(f) === "router.tsx");
  const { routes } = await vite.ssrLoadModule(file);
  await vite.close();
  return pageAddresses(routes);
}

/** Every text of a language file, as "key = text". */
function texts(value, key = "") {
  if (typeof value !== "object" || value === null) return [`${key} = ${JSON.stringify(value)}`];
  return Object.entries(value).flatMap(([name, inner]) =>
    texts(inner, key ? `${key}.${name}` : name),
  );
}

/** The texts and the pictures and sounds of the website, wherever they are kept. */
function readFiles() {
  const files = filesIn(path.join(WEB, "src"));
  const dictionary = (name) => files.find((f) => f.endsWith(path.join("dictionaries", name)));
  const media = [...files, ...filesIn(path.join(WEB, "public"))].filter((f) =>
    /\.(png|webp|svg|jpe?g|ico|mp3|webm|mp4|woff2?)$/.test(f),
  );
  return {
    english: texts(JSON.parse(fs.readFileSync(dictionary("en.json"), "utf8"))),
    arabic: texts(JSON.parse(fs.readFileSync(dictionary("ar.json"), "utf8"))),
    media: media.map((f) => `${path.basename(f)} ${hash(fs.readFileSync(f))}`).sort(),
  };
}

/** The lines that are only in the first list. */
function onlyIn(first, second) {
  const other = new Set(second);
  return first.filter((line) => !other.has(line));
}

/** Prints what changed in one part of the inventory, and says whether something did. */
function compare(name, before, now) {
  const lines = (part) =>
    Array.isArray(part) ? part : Object.entries(part).map((e) => JSON.stringify(e));
  const missing = onlyIn(lines(before), lines(now));
  const added = onlyIn(lines(now), lines(before));
  const moved = JSON.stringify(before) !== JSON.stringify(now);
  const same = !missing.length && !added.length && !moved;
  console.log(`${same ? "same   " : "CHANGED"} ${name}: ${lines(now).length}`);
  for (const line of missing.slice(0, 20)) console.log(`   missing: ${line.slice(0, 300)}`);
  for (const line of added.slice(0, 20)) console.log(`   new:     ${line.slice(0, 300)}`);
  if (moved && !missing.length && !added.length) console.log("   the order changed");
  return same;
}

const now = { ...(await readApi()), pages: await readPages(), ...readFiles() };
if (process.argv[2] === "save") {
  fs.writeFileSync(BASELINE, JSON.stringify(now, null, 1) + "\n");
  for (const [name, part] of Object.entries(now)) {
    console.log(`${name}: ${Array.isArray(part) ? part.length : Object.keys(part).length}`);
  }
  process.exit(0);
}
const before = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
const results = Object.keys(before).map((name) => compare(name, before[name], now[name]));
process.exit(results.every(Boolean) ? 0 : 1);
