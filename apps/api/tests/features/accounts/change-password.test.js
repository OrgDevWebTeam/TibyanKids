// Changing the password (parent settings, FE-08): the rules, and every older login stops working.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { startTestApp, stopTestApp, api, registerParent } from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import User from "../../../src/features/accounts/models/User.js";

const OLD = "Password123!"; // the one registerParent uses
const NEW = "Different456?";

describe("PATCH /auth/password", () => {
  before(startTestApp);
  after(stopTestApp);

  const change = (body, token) => api("/auth/password", { method: "PATCH", token, body });
  const login = (email, password) =>
    api("/auth/login", { method: "POST", body: { email, password } });
  const works = async (token) => (await api("/children", { token })).status;

  it("changes the password and says when", async () => {
    const parent = await registerParent();
    const start = Date.now();
    const res = await change({ currentPassword: OLD, newPassword: NEW }, parent.token);
    assert.equal(res.status, 200);
    assert.ok(new Date(res.json.passwordChangedAt) >= start);

    assert.equal((await login(parent.email, OLD)).status, 401);
    assert.equal((await login(parent.email, NEW)).status, 200);
  });

  it("ends every older login, and keeps the device that made the change signed in", async () => {
    const parent = await registerParent();
    const otherDevice = (await login(parent.email, OLD)).json.token;
    assert.equal(await works(otherDevice), 200);

    const res = await change({ currentPassword: OLD, newPassword: NEW }, parent.token);
    assert.equal(await works(parent.token), 401);
    assert.equal(await works(otherDevice), 401);
    assert.equal(await works(res.json.token), 200);
    assert.equal(await works((await login(parent.email, NEW)).json.token), 200);
  });

  it("leaves other accounts signed in", async () => {
    const parent = await registerParent();
    const other = await registerParent();
    await change({ currentPassword: OLD, newPassword: NEW }, parent.token);
    assert.equal(await works(other.token), 200);
    assert.equal((await login(other.email, OLD)).status, 200);
  });

  it("accepts a token from before tokens had a version, until the password changes", async () => {
    const parent = await registerParent();
    const older = jwt.sign({ userId: parent.userId }, process.env.JWT_SECRET, { expiresIn: "7d" });
    // An account from before the field existed has no version saved either
    await User.collection.updateOne({ email: parent.email }, { $unset: { tokenVersion: "" } });
    assert.equal(await works(older), 200);

    const res = await change({ currentPassword: OLD, newPassword: NEW }, older);
    assert.equal(res.status, 200);
    assert.equal(await works(older), 401);
    assert.equal(await works(res.json.token), 200);
  });

  it("refuses a wrong current password with 403, and changes nothing", async () => {
    const parent = await registerParent();
    const res = await change({ currentPassword: "Wrong123!", newPassword: NEW }, parent.token);
    assert.equal(res.status, 403);
    assert.equal(await works(parent.token), 200);
    assert.equal((await login(parent.email, OLD)).status, 200);
  });

  it("refuses a weak or unchanged password, and anything that is not text", async () => {
    const parent = await registerParent();
    for (const body of [
      {},
      { newPassword: NEW },
      { currentPassword: OLD },
      { currentPassword: OLD, newPassword: OLD },
      { currentPassword: OLD, newPassword: "Ab1!" },
      { currentPassword: OLD, newPassword: "nocapital1!" },
      { currentPassword: OLD, newPassword: "NoSpecial1" },
      { currentPassword: { $ne: "" }, newPassword: NEW },
      { currentPassword: OLD, newPassword: NEW, role: "platform_admin" },
    ]) {
      assert.equal((await change(body, parent.token)).status, 400, JSON.stringify(body));
    }
    assert.equal((await login(parent.email, OLD)).status, 200);
  });

  it("lets only one of two changes sent at the same moment through", async () => {
    const parent = await registerParent();
    const results = await Promise.all([
      change({ currentPassword: OLD, newPassword: NEW }, parent.token),
      change({ currentPassword: OLD, newPassword: "Another789#" }, parent.token),
    ]);
    const passed = results.filter((res) => res.status === 200);
    assert.equal(passed.length, 1, results.map((res) => res.status).join());
    assert.equal(await works(passed[0].json.token), 200);
    assert.equal((await User.findById(parent.userId)).tokenVersion, 1);
  });

  it("is written to the audit log, without any password", async () => {
    const parent = await registerParent();
    await change({ currentPassword: OLD, newPassword: NEW }, parent.token);
    const events = await AuditEvent.find({
      action: "account.password_changed",
      actorId: parent.userId,
    }).lean();
    assert.equal(events.length, 1);
    assert.equal(String(events[0].targetId), parent.userId);
    assert.doesNotMatch(JSON.stringify(events), /Password123|Different456/);
  });

  it("needs a login", async () => {
    assert.equal((await change({ currentPassword: OLD, newPassword: NEW })).status, 401);
  });
});
