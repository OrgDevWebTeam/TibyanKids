// What the API answers while the database cannot be reached. Two things must hold: a visitor without
// a sign-in is refused at once, and nobody who is signed in gets past a security rule.
import { it, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  makeStaff,
  registerParent,
} from "../helpers/api.js";
import { AdminSession } from "../../src/features/progress/models/SessionState.js";
import PlatformSettings from "../../src/shared/models/PlatformSettings.js";
import User from "../../src/features/accounts/models/User.js";

const { default: mongoose } = await import("mongoose");
const { default: app } = await import("../../src/app.js");
const { signToken } = await import("../../src/shared/security/token.js");

const PROTECTED = [
  "/children",
  "/families/me",
  "/notifications",
  "/teacher/children",
  "/admin/shell",
  "/admin/settings",
  "/content",
];
const REAL_FIND = PlatformSettings.findById;
afterEach(() => {
  PlatformSettings.findById = REAL_FIND;
});
after(stopTestApp);
const timed = async (work) => {
  const started = performance.now();
  return { ...(await work()), ms: performance.now() - started };
};
/** A settings query that ends as `end` says. */
const settingsThat = (end) => {
  PlatformSettings.findById = () => ({ lean: end });
};

it("without any connection: 401 for a visitor and 503 for a token, both at once", async () => {
  assert.equal(mongoose.connection.readyState, 0);
  const server = app.listen(0);
  after(() => server.close());
  const ask = (path, token) =>
    timed(async () => {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
      return { status: res.status, json: await res.json() };
    });
  const token = signToken({ _id: new mongoose.Types.ObjectId(), role: "platform_admin" });
  for (const path of PROTECTED) {
    for (const wrong of [undefined, "not-a-token", token.slice(0, -4) + "AAAA"]) {
      const refused = await ask(path, wrong);
      assert.equal(refused.status, 401, path);
      assert.ok(refused.ms < 1000, `${path}: ${refused.ms} ms`);
    }
    const signedIn = await ask(path, token);
    assert.deepEqual([signedIn.status, signedIn.json.error], [503, "unavailable"], path);
    assert.ok(signedIn.ms < 1000, `${path}: ${signedIn.ms} ms`);
  }
  assert.equal((await ask("/health")).status, 200);
  assert.equal((await ask("/platform")).json.error, "unavailable");
});

it("never lets an idle admin in while the settings cannot be read", async () => {
  await startTestApp();
  await PlatformSettings.create({ version: 1, values: { adminIdleMinutes: 15 } });
  const admin = await makeStaff("platform_admin");
  const parent = await registerParent();
  const read = (who) => timed(() => api("/notifications", { token: who.token }));
  assert.equal((await read(admin)).status, 200);
  const _id = createHash("sha256").update(admin.token).digest("hex");
  await AdminSession.updateOne({ _id }, { lastSeenAt: new Date(Date.now() - 20 * 60000) });

  settingsThat(async () => {
    throw new Error("connection lost");
  });
  for (const who of [admin, parent]) {
    const res = await read(who);
    assert.deepEqual([res.status, res.json.error], [503, "unavailable"]);
    assert.doesNotMatch(JSON.stringify(res.json), /connection lost/);
  }
  // It answers nothing at all
  settingsThat(() => new Promise(() => {}));
  const slow = await read(admin);
  assert.equal(slow.status, 503);
  assert.ok(slow.ms < 4000, `${slow.ms} ms`);
  // A refused request did not count as a use of the login, so it is still idle
  PlatformSettings.findById = REAL_FIND;
  const back = await read(admin);
  assert.deepEqual([back.status, back.json.error], [401, "session_idle"]);
  assert.equal((await read(parent)).status, 200);
});

it("makes no account with a language it could not read", async () => {
  settingsThat(async () => {
    throw new Error("connection lost");
  });
  const body = {
    name: "New",
    email: "late@test.com",
    password: "Password123!",
    policyVersion: "v1",
  };
  const register = () => api("/auth/register", { method: "POST", body });
  assert.equal((await register()).status, 503);
  assert.equal(await User.countDocuments({ email: body.email }), 0);
  PlatformSettings.findById = REAL_FIND;
  assert.equal((await register()).status, 201);
});

it("after a connection is lost, still refuses a visitor at once", async () => {
  const admin = await makeStaff("platform_admin");
  assert.equal((await api("/admin/shell", { token: admin.token })).status, 200);
  await mongoose.disconnect();
  const visitor = await timed(() => api("/children"));
  assert.equal(visitor.status, 401);
  assert.ok(visitor.ms < 1000, `${visitor.ms} ms`);
  const signedIn = await timed(() => api("/admin/shell", { token: admin.token }));
  assert.equal(signedIn.status, 503);
  assert.ok(signedIn.ms < 1000, `${signedIn.ms} ms`);
  assert.equal((await fetch(apiUrl("/health"))).status, 200);
});
