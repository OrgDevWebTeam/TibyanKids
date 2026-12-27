// Calls every API route as a visitor and as each kind of user, and keeps the answers: the status and
// the names of the fields. So a changed permission or a missing field shows.
//   node tools/refactor/access.mjs save | check
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const API = path.resolve(import.meta.dirname, "../../apps/api");
const BASELINE = path.join(import.meta.dirname, "access.json");
const INVENTORY = path.join(import.meta.dirname, "baseline.json");
const ROLES = [
  "visitor",
  "parent",
  "child",
  "teacher",
  "content_admin",
  "reviewer",
  "platform_admin",
];
const UNKNOWN_ID = "64b000000000000000000001";
const SECRET = "refactor-check-only-refactor-check-only";

Object.assign(process.env, {
  NODE_ENV: "development",
  DATABASE: "mongodb://x:<PASSWORD>@localhost/x",
  DATABASE_PASSWORD: "x",
  JWT_SECRET: SECRET,
  CLIENT_ORIGIN: "http://localhost:3000",
  AI_SERVICE_URL: "http://127.0.0.1:1",
  MAIL_LOG: "off",
  TRUST_PROXY: "1",
  CACHE_TTL_SECONDS: "0",
  API_RATE_LIMIT: "1000000",
  AUTH_RATE_LIMIT: "1000000",
  UPLOAD_RATE_LIMIT: "1000000",
});
const require = createRequire(path.join(API, "package.json"));
const { default: mongoose } = await import(pathToFileURL(require.resolve("mongoose")));
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const jwt = require("jsonwebtoken");
let counter = 0;

/** A new account of this role, so no request changes what the next one finds. */
async function makeActor(role) {
  if (role === "visitor") return { childId: UNKNOWN_ID };
  counter += 1;
  const user = await mongoose.model("User").create({
    name: "Check",
    email: `check${counter}@test.com`,
    passwordHash: "not-a-real-hash",
    role: role === "child" ? "parent" : role,
    emailVerifiedAt: new Date(),
  });
  const claims = { userId: user._id, tokenVersion: 0 };
  let childId = UNKNOWN_ID;
  if (role === "parent" || role === "child") {
    const family = await mongoose
      .model("Family")
      .create({ name: "Check family", parentId: user._id });
    const child = await mongoose.model("Child").create({
      familyId: family._id,
      name: "Sara",
      dateOfBirth: new Date(Date.UTC(new Date().getUTCFullYear() - 9, 0, 15)),
      status: "active",
    });
    childId = String(child._id);
    if (role === "child") Object.assign(claims, { childId: child._id, childVersion: 0 });
  }
  const options = { algorithm: "HS256", expiresIn: "1h", jwtid: String(counter) };
  return { childId, token: jwt.sign(claims, SECRET, options) };
}

/** The address with real-looking ids in place of its parameters. */
function fillAddress(route, childId) {
  return route.replace(/:(\w+)/g, (_, name) => {
    const isChild = /child/i.test(name) || route.startsWith("/api/v1/children/:" + name);
    return isChild ? childId : UNKNOWN_ID;
  });
}

/** The answer in short: the status, and the names of the fields. */
async function summary(response) {
  const text = await response.text();
  if (!response.headers.get("content-type")?.includes("json")) return `${response.status} not json`;
  const answer = JSON.parse(text);
  const reason = response.status >= 400 ? ` "${answer.message}"` : "";
  return `${response.status} {${Object.keys(answer).sort()}}${reason}`;
}

/** Calls one route as one role. */
async function ask(base, route, role) {
  const { childId, token } = await makeActor(role);
  const [method, address] = route.split(" ");
  const headers = { "content-type": "application/json" };
  headers["x-forwarded-for"] = `10.${counter >> 16}.${(counter >> 8) & 255}.${counter & 255}`;
  if (token) headers.authorization = `Bearer ${token}`;
  const body = method === "GET" ? undefined : "{}";
  const url = base + fillAddress(address, childId);
  return summary(await fetch(url, { method, headers, body, signal: AbortSignal.timeout(20000) }));
}

const { routes } = JSON.parse(fs.readFileSync(INVENTORY, "utf8"));
const calls = new Set(routes.filter((r) => !r.startsWith("USE")).map((r) => r.split(" : ")[0]));
const { default: app } = await import(pathToFileURL(path.join(API, "src/app.js")));
const database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await mongoose.connect(database.getUri());
for (const model of Object.values(mongoose.models)) await model.init();
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const answers = {};
for (const route of calls) {
  for (const role of ROLES) {
    answers[`${role} ${route}`] = await ask(base, route, role).catch(
      (error) => `no answer: ${error.name}`,
    );
  }
}
server.close();
await mongoose.disconnect();
await database.stop();

if (process.argv[2] === "save") {
  fs.writeFileSync(BASELINE, JSON.stringify(answers, null, 1) + "\n");
  console.log(`${calls.size} routes, ${Object.keys(answers).length} answers`);
  process.exit(0);
}
const before = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
const names = Object.keys({ ...before, ...answers });
const changed = names.filter((name) => before[name] !== answers[name]);
console.log(`${names.length} answers, ${changed.length} changed`);
for (const name of changed.slice(0, 40))
  console.log(`${name}\n   ${before[name]}\n   ${answers[name]}`);
process.exit(changed.length ? 1 : 0);
