import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import AuditEvent from "../../src/shared/models/AuditEvent.js";
import User from "../../src/features/accounts/models/User.js";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../helpers/api.js";
import mongoose from "mongoose";

const consent = (childId, status) => ({ childId, status, policyVersion: "v1" });

describe("audit coverage (SEC-007)", () => {
  let a, id;

  before(async () => {
    await startTestApp();
    a = await registerParent();
    id = (await createChild(a.token))._id;
  });
  after(stopTestApp);

  it("granting consent writes a consent.granted event", async () => {
    const res = await api("/consents", {
      method: "POST",
      token: a.token,
      body: consent(id, "granted"),
    });
    assert.equal(res.status, 201);

    const events = await AuditEvent.find({ action: "consent.granted", targetId: id });
    assert.equal(events.length, 1);
    assert.equal(String(events[0].actorId), a.userId);
    assert.equal(events[0].actorRole, "parent");
    assert.equal(events[0].targetType, "Child");
    assert.equal(events[0].result, "success");
  });

  it("withdrawing consent writes a consent.withdrawn event", async () => {
    const res = await api("/consents", {
      method: "POST",
      token: a.token,
      body: consent(id, "withdrawn"),
    });
    assert.equal(res.status, 201);

    const events = await AuditEvent.find({ action: "consent.withdrawn", targetId: id });
    assert.equal(events.length, 1);
    assert.equal(String(events[0].actorId), a.userId);
  });

  it("a refused role check writes an access.denied event", async () => {
    // A parent is not allowed to create content.
    const res = await api("/content", { method: "POST", token: a.token, body: {} });
    assert.equal(res.status, 403);

    const events = await AuditEvent.find({ action: "access.denied", actorId: a.userId });
    assert.equal(events.length, 1);
    assert.equal(events[0].result, "denied");
  });

  it("audit events never contain child data, passwords or tokens", async () => {
    const events = await AuditEvent.find({ actorId: a.userId }).lean();
    assert.ok(events.length >= 3);
    const text = JSON.stringify(events);
    assert.ok(!text.includes("Sara"), "child name found in the audit log");
    assert.ok(!text.includes("Password123!"), "password found in the audit log");
    assert.ok(!text.includes(a.token), "token found in the audit log");
  });

  it("another family's attempt on a child is refused (404) and logged on every route", async () => {
    const b = await registerParent();
    const attempts = [
      ["GET", `/children/${id}`],
      ["PATCH", `/children/${id}`, { name: "Hacked" }],
      ["PATCH", `/children/${id}/archive`],
      ["GET", `/consents/${id}`],
      ["GET", `/consents/${id}/status`],
      ["POST", "/consents", consent(id, "granted")],
    ];
    for (const [method, path, body] of attempts) {
      const res = await api(path, { method, token: b.token, body });
      assert.equal(res.status, 404, `${method} ${path} should be 404`);
    }

    const events = await AuditEvent.find({ action: "access.denied", actorId: b.userId });
    assert.equal(events.length, attempts.length);
    for (const event of events) {
      assert.equal(event.result, "denied");
      assert.equal(event.targetType, "Child");
      assert.equal(String(event.targetId), id);
    }
  });

  it("asking for a child that does not exist is not logged as a denial", async () => {
    const c = await registerParent();
    const missing = new mongoose.Types.ObjectId();
    const res = await api(`/children/${missing}`, { token: c.token });
    assert.equal(res.status, 404);
    assert.equal(
      await AuditEvent.countDocuments({ actorId: c.userId, action: "access.denied" }),
      0,
    );
  });

  const actionsBy = async (userId) =>
    (await AuditEvent.find({ actorId: userId }).sort({ createdAt: 1, _id: 1 }).lean()).map(
      ({ action, result }) => (result === "success" ? action : `${action} ${result}`),
    );

  it("records an account from its first day: sign-up, sign-ins and the ones that failed", async () => {
    const email = "first.day@test.com";
    const password = "Password123!";
    const made = await api("/auth/register", {
      method: "POST",
      body: {
        name: "First Day",
        email,
        password,
        country: "US",
        policyVersion: "v1",
        childConsent: true,
      },
    });
    assert.equal(made.status, 201);
    const userId = made.json.user.id;
    await User.updateOne({ _id: userId }, { $set: { emailVerifiedAt: new Date() } });
    const login = (body) =>
      api("/auth/login", { method: "POST", body: { email, password, ...body } });
    assert.equal((await login()).status, 200);
    assert.equal((await login({ password: "Wrong-password1!" })).status, 401);
    assert.equal((await login({ email: "nobody.here@test.com" })).status, 401);
    await User.updateOne({ _id: userId }, { $set: { status: "suspended" } });
    assert.equal((await login()).status, 403);

    assert.deepEqual(await actionsBy(userId), ["account.registered", "account.signed_in"]);
    const failed = await AuditEvent.find({ action: "account.sign_in_failed" })
      .sort({ _id: 1 })
      .lean();
    // Nobody proved who they are, so there is no actor
    assert.ok(failed.every((event) => !event.actorId && event.result === "denied"));
    assert.deepEqual(
      failed.map((event) => [event.targetId ? String(event.targetId) : null, event.meta.reason]),
      [
        [userId, "wrong_password"],
        [null, "unknown_email"],
        [userId, "suspended"],
      ],
    );
    const text = JSON.stringify(await AuditEvent.find().lean());
    assert.doesNotMatch(text, /@test\.com|First Day|Wrong-password/);
  });

  it("records what a parent changes, by the names of the fields and never their values", async () => {
    const parent = await registerParent();
    const child = await createChild(parent.token);
    const send = async (method, path, body, status = 200) =>
      assert.equal((await api(path, { method, token: parent.token, body })).status, status, path);
    await AuditEvent.collection.deleteMany({ actorId: new mongoose.Types.ObjectId(parent.userId) });
    await send("PATCH", "/families/me", { name: "Renamed Person" });
    await send("PATCH", "/families/me/notifications", { productNews: true });
    await send("PATCH", `/children/${child._id}`, { name: "Renamed Child" });
    await send("PUT", `/children/${child._id}/pin`, { pin: "4826" });
    await send("DELETE", `/children/${child._id}/pin`, undefined, 204);
    // Refused, so nothing happened
    await send("PATCH", "/families/me", { name: "" }, 400);
    await send("PATCH", `/children/${child._id}/archive`);
    assert.deepEqual(await actionsBy(parent.userId), [
      "account.updated",
      "account.notifications_updated",
      "child.updated",
      "child.pin_changed",
      "child.pin_removed",
      "child.archived",
    ]);
    const events = await AuditEvent.find({ actorId: parent.userId }).sort({ _id: 1 }).lean();
    assert.equal(events[0].meta.field, "name");
    assert.equal(events[1].meta.newValue, "productNews: on");
    assert.ok(events.slice(2).every((event) => String(event.targetId) === String(child._id)));
    assert.doesNotMatch(JSON.stringify(events), /Renamed|4826/);
  });

  // child.data_accessed is covered where it is written: recordings, teacher-listening,
  // admin-children, admin-observations and admin-settings (.test.js).
  // Changes to an account and its role are covered in admin-users.test.js and admin-staff.test.js
  // Content events (created, updated, version created, published, archived) are covered in
  // content-versioning.test.js, which creates staff users directly.
});
