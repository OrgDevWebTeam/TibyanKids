// "Last active" on the Users page: when a person last used their account
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";
import User from "../../../src/features/accounts/models/User.js";
import { LAST_ACTIVE_STEP_MS } from "../../../src/shared/security/lastActive.js";

describe("last active", () => {
  before(startTestApp);
  after(stopTestApp);

  const saved = (id) => User.findById(id).select("lastActiveAt updatedAt").lean();
  const set = (id, lastActiveAt) =>
    User.updateOne({ _id: id }, { $set: { lastActiveAt } }, { timestamps: false });

  it("is unknown until the account is used, and is then in the list and the details", async () => {
    const admin = await makeStaff("platform_admin");
    const teacher = await makeStaff("teacher");
    const read = async (path) => (await api("/admin/users" + path, { token: admin.token })).json;
    const shown = async () => (await read("?scope=staff&search=" + teacher.id)).users[0];
    assert.equal((await shown()).lastActiveAt, null);

    const start = new Date();
    await api("/notifications", { token: teacher.token });
    const { lastActiveAt } = await shown();
    assert.ok(new Date(lastActiveAt) >= start);
    const { user } = await read("/" + teacher.id + "?scope=staff");
    assert.equal(user.lastActiveAt, lastActiveAt);
  });

  it("is written again only after some minutes, and is not a change of the account", async () => {
    const parent = await registerParent();
    const recent = new Date(Date.now() - LAST_ACTIVE_STEP_MS / 2);
    await set(parent.userId, recent);
    await api("/families/me", { token: parent.token });
    const before = await saved(parent.userId);
    assert.deepEqual(before.lastActiveAt, recent);

    await set(parent.userId, new Date(Date.now() - LAST_ACTIVE_STEP_MS * 2));
    await api("/families/me", { token: parent.token });
    const later = await saved(parent.userId);
    assert.ok(later.lastActiveAt > recent);
    assert.deepEqual(later.updatedAt, before.updatedAt);
  });

  it("does not count a refused login token", async () => {
    const teacher = await makeStaff("teacher");
    await User.updateOne({ _id: teacher.id }, { $inc: { tokenVersion: 1 } });
    assert.equal((await api("/notifications", { token: teacher.token })).status, 401);
    assert.equal((await saved(teacher.id)).lastActiveAt, undefined);
  });
});
