// A child signs in with the QR from the parent's screen, and reaches only their own screens
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import User from "../../../src/features/accounts/models/User.js";

const { default: childrenRoutes } =
  await import("../../../src/features/children/routes/childrenRoutes.js");
const { childMayCall } = await import("../../../src/shared/security/childAccess.js");

const SOME_ID = "a".repeat(24);

describe("child login by QR", () => {
  before(async () => {
    await startTestApp();
    await Child.init();
  });
  after(stopTestApp);

  const consent = (parent, child, status) =>
    api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status, policyVersion: "v1" },
    });
  async function makeFamily() {
    const parent = await registerParent();
    const child = await createChild(parent.token);
    assert.equal((await consent(parent, child, "granted")).status, 201);
    return { parent, child };
  }
  const makeQr = ({ parent, child }) =>
    api(`/children/${child.id}/child-login`, { method: "POST", token: parent.token });
  const scan = (code) => api("/auth/child-login", { method: "POST", body: { code } });
  async function signIn(family) {
    const res = await scan((await makeQr(family)).json.code);
    assert.equal(res.status, 200);
    return res.json.token;
  }
  const today = (child, token) => api(`/children/${child.id}/today`, { token });

  it("signs the child in, for an hour", async () => {
    const family = await makeFamily();
    const qr = await makeQr(family);
    assert.equal(qr.status, 201);
    const minutes = (new Date(qr.json.expiresAt) - Date.now()) / 60_000;
    assert.ok(minutes > 59.5 && minutes <= 60);

    const res = await scan(qr.json.code);
    assert.equal(res.status, 200);
    assert.equal(res.json.child.id, family.child.id);
    assert.equal("dateOfBirth" in res.json.child, false);
    const { exp, iat } = jwt.decode(res.json.token);
    assert.equal(exp - iat, 60 * 60);
    assert.equal((await today(family.child, res.json.token)).status, 200);
  });

  it("works once, also when two devices scan it at the same moment", async () => {
    const { code } = (await makeQr(await makeFamily())).json;
    const results = await Promise.all([scan(code), scan(code), scan(code)]);
    assert.deepEqual(results.map((res) => res.status).sort(), [200, 401, 401]);
    assert.equal((await scan(code)).status, 401);
  });

  it("stays the same code until it is used or its hour is over, then there is a new one", async () => {
    const family = await makeFamily();
    const made = () =>
      AuditEvent.countDocuments({ action: "child.login_created", targetId: family.child.id });
    // Two screens asking together show one code
    const [one, two] = await Promise.all([makeQr(family), makeQr(family)]);
    assert.equal(one.json.code, two.json.code);
    const first = one.json.code;
    const audited = await made();

    await Child.updateOne(
      { _id: family.child.id },
      { loginCodeExpiresAt: new Date(Date.now() + 5 * 60_000) },
    );
    const again = await makeQr(family);
    assert.deepEqual([again.status, again.json.code], [200, first]);
    assert.ok(again.json.secondsLeft > 290 && again.json.secondsLeft <= 300);
    assert.equal(await made(), audited, "showing it again is not a new way in");

    assert.equal((await scan(first)).status, 200);
    const second = await makeQr(family);
    assert.equal(second.status, 201);
    assert.notEqual(second.json.code, first);

    await Child.updateOne(
      { _id: family.child.id },
      { loginCodeExpiresAt: new Date(Date.now() - 1000) },
    );
    assert.equal((await scan(second.json.code)).status, 401);
    const third = await makeQr(family);
    assert.equal(third.status, 201);
    assert.ok(third.json.secondsLeft > 3590 && third.json.secondsLeft <= 3600);
    assert.equal((await scan(third.json.code)).status, 200);
  });

  it("refuses a code the parent ended and a made-up one", async () => {
    const family = await makeFamily();
    const { code } = (await makeQr(family)).json;
    await api(`/children/${family.child.id}/child-login`, {
      method: "DELETE",
      token: family.parent.token,
    });
    assert.equal((await scan(code)).status, 401);
    assert.notEqual((await makeQr(family)).json.code, code);
    assert.equal((await scan("a".repeat(43))).status, 401);
    for (const code of ["", "short", { $ne: "" }, undefined]) {
      assert.equal((await scan(code)).status, 400);
    }
  });

  it("is made only by the child's own parent, with consent", async () => {
    const [family, other] = [await makeFamily(), await makeFamily()];
    const mixed = { parent: other.parent, child: family.child };
    assert.equal((await makeQr(mixed)).status, 404);
    const teacher = await makeStaff("teacher");
    assert.equal((await makeQr({ parent: teacher, child: family.child })).status, 403);
    const token = await signIn(family);
    assert.equal((await makeQr({ parent: { token }, child: family.child })).status, 403);

    const { code } = (await makeQr(family)).json;
    await consent(family.parent, family.child, "withdrawn");
    assert.equal((await makeQr(family)).status, 403);
    assert.equal((await scan(code)).status, 401);
    assert.equal((await today(family.child, token)).status, 401);
  });

  it("never stores the code as it is, and never shows what it stores", async () => {
    const family = await makeFamily();
    const { code } = (await makeQr(family)).json;
    const stored = await Child.collection.findOne({
      name: "Sara",
      loginCodeHash: { $exists: true },
    });
    assert.ok(!JSON.stringify(stored).includes(code));
    const child = await Child.findById(family.child.id).select(
      "+loginCodeHash +loginCodeSealed +loginCodeExpiresAt +loginVersion",
    );
    assert.ok(child.loginCodeHash);
    assert.doesNotMatch(JSON.stringify(child.toJSON()), /login/i);
  });

  it("reaches only this child, not a brother or sister or another family", async () => {
    const family = await makeFamily();
    const sibling = await createChild(family.parent.token, { name: "Omar" });
    await consent(family.parent, sibling, "granted");
    const stranger = await makeFamily();
    const token = await signIn(family);

    for (const child of [sibling, stranger.child]) {
      assert.equal((await today(child, token)).status, 403);
      assert.equal((await api(`/content?childId=${child.id}`, { token })).status, 403);
    }
    assert.equal((await api("/children", { token })).status, 403);
  });

  it("reads content only as this child", async () => {
    const family = await makeFamily();
    const token = await signIn(family);
    const { id } = family.child;
    assert.equal((await api(`/content?childId=${id}`, { token })).status, 200);
    assert.equal((await api("/content", { token })).status, 403);
    assert.equal((await api(`/content?childId=${id}&childId=${SOME_ID}`, { token })).status, 403);
    assert.equal((await api(`/content/${SOME_ID}?childId=${id}`, { token })).status, 404);
    assert.equal((await api(`/stories/${SOME_ID}/task?childId=${id}`, { token })).status, 404);
    assert.equal((await api("/quran/ayat", { token })).status, 200);
  });

  it("cannot touch the parent's side", async () => {
    const family = await makeFamily();
    const token = await signIn(family);
    const { id } = family.child;
    for (const [method, path, body] of [
      ["PATCH", `/children/${id}`, { name: "New" }],
      ["DELETE", `/children/${id}`, { confirmName: "Sara" }],
      ["PATCH", `/children/${id}/archive`],
      ["GET", `/children/${id}/pin`],
      ["PUT", `/children/${id}/pin`, { pin: "1234" }],
      ["DELETE", `/children/${id}/pin`],
      ["DELETE", `/children/${id}/photo`],
      ["GET", `/children/${id}/teachers/${SOME_ID}/photo`],
      ["PUT", "/teacher/profile/photo"],
      ["POST", `/children/${id}/tasks/${SOME_ID}/observe`, { status: "done" }],
      ["POST", `/children/${id}/bookings`, {}],
      ["GET", `/children/${id}/sessions/past`],
      ["POST", `/children/${id}/group-sessions/${SOME_ID}/enroll`],
      ["GET", `/children/${id}/summaries`],

      ["GET", `/children/${id}/insights/weekly`],
      ["GET", "/families/me"],
      ["GET", "/families/me/export"],
      ["DELETE", "/families/me", { password: "Password123!" }],
      ["GET", "/notifications"],
      ["PATCH", "/notifications/read", { lastNotificationId: SOME_ID }],
      ["GET", `/consents/${id}`],
      ["POST", "/consents", { childId: id, status: "withdrawn", policyVersion: "v1" }],
      ["GET", `/tasks?childId=${id}`],
      ["PATCH", "/auth/password", { currentPassword: "Password123!", newPassword: "Other456?" }],
      ["PATCH", "/auth/email", { email: "child@test.com" }],
      ["GET", "/admin/dashboard"],
      ["GET", "/curriculum/competencies"],
      ["GET", "/teacher/children"],
      ["GET", "/teacher/messages"],
      ["GET", "/teacher/dashboard"],
      ["GET", "/admin/audit"],
      ["GET", "/admin/users"],
      ["GET", `/admin/users/${SOME_ID}`],
      ["POST", "/admin/users", { name: "A", email: "a@test.com", role: "teacher", password: "x" }],
      ["PATCH", `/admin/users/${SOME_ID}/role`, { role: "teacher", password: "x" }],
      ["POST", `/admin/users/${SOME_ID}/suspend`, { reason: "other", password: "x" }],
      ["POST", `/admin/users/${SOME_ID}/reactivate`, { password: "x" }],
      ["POST", "/reports", { type: "technical", subject: "Test", description: "Issue" }],

      ["PATCH", `/content/${SOME_ID}/reject`, { notes: ["No"] }],
      ["PATCH", `/content/${SOME_ID}/reviewer`, { reviewerId: null }],
      ["GET", "/content/reviewers"],
      ["GET", "/admin/children?search=sara"],
      ["GET", `/content/${SOME_ID}/problems`],
      ["GET", `/content/${SOME_ID}/history`],
    ]) {
      const res = await api(path, { method, token, body });
      assert.equal(res.status, 403, `${method} ${path} gave ${res.status}`);
    }
    assert.ok(
      await AuditEvent.exists({ action: "access.denied", actorRole: "child", targetId: id }),
    );
  });

  it("is closed to every route that is not named here", () => {
    // Adding a route to a child's login must be a decision, so it has to be written down here too
    const open = [
      "GET /:id",
      "GET /:id/growth",
      "GET /:id/rewards",
      "GET /:id/tasks",
      "POST /:id/tasks/after-planet",
      "POST /:id/tasks/:assignmentId/reflect",
      "POST /:id/stories/:storyId/complete",
      "POST /:id/recitation-attempts",
      "POST /:id/quran-sessions",
      "GET /:id/quran-sessions/current",
      "POST /:id/quran-sessions/:sessionId/attempts",
      "GET /:id/photo",
      "GET /:id/name-clip",
      "GET /:id/profile",
      "GET /:id/today",
      "PUT /:id/pet",
      "GET /:id/planet-progress",
      "GET /:id/quran-progress",
      "GET /:id/faith/lesson",
      "POST /:id/faith/questions/:code/answer",
      "POST /:id/faith/lesson/complete",
      "GET /:id/character/lesson",
      "POST /:id/character/questions/:code/answer",
      "POST /:id/character/lesson/complete",
      "GET /:id/bookings",
      "POST /:id/bookings/:bookingId/room",
      "GET /:id/group-sessions",
      "POST /:id/group-sessions/:sessionId/room",
      "GET /:id/arabic/items",
      "GET /:id/arabic/progress",
      "POST /:id/arabic/letters/:code/complete",
      "POST /:id/arabic/words/:code/attempts",
      "POST /:id/arabic/meanings/:code/answer",
      "POST /:id/arabic/questions/:code/answer",
      "GET /:id/placement",
      "POST /:id/placement",
      "POST /:id/placement/:assessmentId/answers",
      "POST /:id/placement/:assessmentId/readings/:code",
    ];
    const reached = childrenRoutes.stack
      .filter((layer) => layer.route)
      .flatMap(({ route }) =>
        Object.keys(route.methods).map((method) => `${method.toUpperCase()} ${route.path}`),
      )
      .filter((name) => {
        const [method, path] = name.split(" ");
        const url = `/api/v1/children${path.replace(/:\w+/g, SOME_ID)}`;
        return childMayCall({ method, url }, SOME_ID);
      });
    assert.deepEqual(reached.sort(), open.sort());
  });

  it("refuses an address written in another way", () => {
    const may = (url, method = "GET") => childMayCall({ method, url }, SOME_ID);
    assert.equal(may(`/api/v1/children/${SOME_ID}/today?x=1`), true);
    for (const url of [
      `/api/v1/children/${SOME_ID}/../${"b".repeat(24)}/today`,
      `/api/v1/children/${SOME_ID}/summaries?/today`,
      `/api/v1/children/${SOME_ID}%2Ftoday`,
      `/api/v1/children/${SOME_ID}/Today`,
      `/api/v1/children/${SOME_ID}0/today`,
      `http://x/api/v1/children/${SOME_ID}/today`,
      `/api/v1/content?childId[]=${SOME_ID}`,
    ]) {
      assert.equal(may(url), false, url);
    }
  });

  it("ends when the parent signs the child out, or changes the password", async () => {
    const family = await makeFamily();
    const { parent, child } = family;
    const token = await signIn(family);
    const waiting = (await makeQr(family)).json.code;
    const out = await api(`/children/${child.id}/child-login`, {
      method: "DELETE",
      token: parent.token,
    });
    assert.equal(out.status, 204);
    assert.equal((await today(child, token)).status, 401);
    assert.equal((await scan(waiting)).status, 401);

    const again = await signIn(family);
    assert.equal((await today(child, again)).status, 200);
    await api("/auth/password", {
      method: "PATCH",
      token: parent.token,
      body: { currentPassword: "Password123!", newPassword: "Different456?" },
    });
    assert.equal((await today(child, again)).status, 401);
  });

  it("ends when the parent's account is suspended or the child is archived", async () => {
    const family = await makeFamily();
    const token = await signIn(family);
    await User.updateOne({ _id: family.parent.userId }, { status: "suspended" });
    assert.equal((await today(family.child, token)).status, 401);
    await User.updateOne({ _id: family.parent.userId }, { status: "active" });
    assert.equal((await today(family.child, token)).status, 200);
    await api(`/children/${family.child.id}/archive`, {
      method: "PATCH",
      token: family.parent.token,
    });
    assert.equal((await today(family.child, token)).status, 401);
  });

  it("is written to the audit log", async () => {
    const family = await makeFamily();
    await signIn(family);
    const events = await AuditEvent.find({ targetId: family.child.id }).lean();
    const roles = Object.fromEntries(events.map((event) => [event.action, event.actorRole]));
    assert.equal(roles["child.login_created"], "parent");
    assert.equal(roles["child.signed_in"], "child");
  });
});
