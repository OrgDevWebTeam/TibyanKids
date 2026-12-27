// The platform's settings (docs/contracts/admin-settings.md)
import { it, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  makeStaff,
  createChild,
} from "../../helpers/api.js";
import {
  AdminConfirmation,
  AdminAttempts,
} from "../../../src/features/admin/models/AdminConfirmation.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import Family from "../../../src/features/accounts/models/Family.js";
import PlatformSettings from "../../../src/shared/models/PlatformSettings.js";
import {
  AdminSession,
  ProgressAccess,
} from "../../../src/features/progress/models/SessionState.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherAvailability from "../../../src/features/teaching/models/TeacherAvailability.js";
import User from "../../../src/features/accounts/models/User.js";

process.env.API_RATE_LIMIT = "5000";
await startTestApp();
after(stopTestApp);
const { settings } = await import("../../../src/shared/settings/platformSettings.js");
const { signToken } = await import("../../../src/shared/security/token.js");
const PASSWORD = "Password123!";
const passwordHash = await bcrypt.hash(PASSWORD, 4);
const path = "/admin/settings";
let admin;
async function makeAdmin() {
  const made = await makeStaff("platform_admin");
  await User.updateOne({ _id: made.id }, { passwordHash });
  return made;
}
const get = async (who = admin) => api(path, { token: who.token });
const value = async (key) => (await get()).json.settings[key].value;
const send = (body, who = admin) => api(path, { method: "POST", token: who.token, body });
const ask = (values, who = admin) =>
  api("/admin/reauthentication", {
    method: "POST",
    token: who.token,
    body: { path: "/settings", values },
  });
/** { key: to } as the page sends it: each with the value it shows, and the version. */
async function changesOf(to, who) {
  const { version, settings: now } = (await get(who)).json;
  return {
    version,
    changes: Object.fromEntries(
      Object.entries(to).map(([key, next]) => [key, { from: now[key]?.value, to: next }]),
    ),
  };
}
const low = async (to) => send(await changesOf(to));
async function high(to, who = admin) {
  const values = await changesOf(to, who);
  const { confirmationId } = (await ask(values, who)).json;
  return send({ ...values, confirmationId, password: PASSWORD }, who);
}
const saved = () => PlatformSettings.countDocuments();
const updates = () => AuditEvent.find({ action: "settings.updated" }).sort({ _id: 1 }).lean();
const agoMinutes = (minutes) => new Date(Date.now() - minutes * 60000);
const sessionOf = (who) => ({ _id: createHash("sha256").update(who.token).digest("hex") });

beforeEach(async () => {
  for (const Model of [PlatformSettings, AdminSession, AdminConfirmation, AdminAttempts])
    await Model.deleteMany({});
  await AuditEvent.collection.deleteMany({});
  admin = await makeAdmin();
});

it("is read and changed by platform admins only", async () => {
  const body = { version: 0, changes: { timeZone: { from: "UTC", to: "Asia/Amman" } } };
  for (const role of ["teacher", "content_admin", "reviewer"]) {
    const who = await makeStaff(role);
    for (const res of [await get(who), await send(body, who), await ask(body, who)]) {
      assert.equal(res.status, 403);
      assert.ok(!JSON.stringify(res.json).includes("UTC"));
    }
  }
  const parent = await registerParent();
  assert.equal((await get(parent)).status, 403);
  assert.equal((await api(path)).status, 401);
  assert.equal(await saved(), 0);
  assert.deepEqual(Object.keys((await api("/platform")).json), [
    "defaultLanguage",
    "googleClientId",
    "supportEmail",
    "instagramUrl",
    "youtubeUrl",
    "facebookUrl",
    "whatsappNumber",
  ]);
});

it("starts with what the platform does today, and marks the risk and state itself", async () => {
  const { json } = await get();
  const of = (field) =>
    Object.fromEntries(Object.entries(json.settings).map(([key, s]) => [key, s[field]]));
  assert.equal(json.version, 0);
  assert.deepEqual(of("value"), {
    timeZone: "UTC",
    supportEmail: null,
    instagramUrl: null,
    youtubeUrl: null,
    facebookUrl: null,
    whatsappNumber: null,
    defaultLanguage: "ar",
    siteAddress: "http://localhost:5173",
    googleClientId: null,
    childSessionMinutes: 60,
    trialDays: 0,
    lessonMinutes: 30,
    reviewSamplePercent: 10,
    parentConsent: true,
    childDataReason: false,
    auditRetentionDays: null,
    inactiveChildMonths: null,
    adminTwoStep: false,
    adminIdleMinutes: null,
    reauthMinutes: 5,
    apiRateLimit: 5000,
    authRateLimit: 1000,
    uploadRateLimit: 60,
  });
  assert.deepEqual(
    Object.keys(of("risk")).filter((key) => !of("risk")[key]),
    [
      "timeZone",
      "supportEmail",
      "instagramUrl",
      "youtubeUrl",
      "facebookUrl",
      "whatsappNumber",
      "defaultLanguage",
      "childSessionMinutes",
      "lessonMinutes",
      "reviewSamplePercent",
    ],
  );
  assert.equal(json.settings.parentConsent.state, "locked");
  assert.equal(json.settings.adminTwoStep.state, "active");
  for (const key of ["auditRetentionDays", "inactiveChildMonths"])
    assert.equal(json.settings[key].state, "saved_only");
});

it("saves low-risk changes without a password, one audit event each", async () => {
  const { status, json } = await low({
    timeZone: "Asia/Amman",
    supportEmail: " Help@School.org ",
  });
  assert.equal(status, 200);
  assert.equal(json.version, 1);
  assert.equal(json.settings.supportEmail.value, "help@school.org");
  // For the landing page's footer
  assert.equal((await api("/platform")).json.supportEmail, "help@school.org");
  const events = await updates();
  assert.deepEqual(
    events.map(({ meta }) => [meta.field, meta.oldValue, meta.newValue, meta.method]),
    [
      ["timeZone", "UTC", "Asia/Amman", "none"],
      ["supportEmail", "not set", "help@school.org", "none"],
    ],
  );
  assert.deepEqual(
    json.events.map((e) => e.auditId),
    events.map((e) => String(e._id)),
  );
  assert.equal(String(events[0].actorId), admin.id);
  const log = await api("/admin/audit-events?action=settings.updated", { token: admin.token });
  assert.equal(log.json.items[1].meta.newValue, "Asia/Amman");
});

it("shows visitors our accounts and WhatsApp number until an admin takes them off", async () => {
  const visitor = async () => {
    const { json } = await api("/platform");
    return [json.instagramUrl, json.youtubeUrl, json.facebookUrl, json.whatsappNumber];
  };
  assert.deepEqual(await visitor(), [null, null, null, null]);
  const links = {
    instagramUrl: "https://www.instagram.com/tibyan.test?hl=ar",
    youtubeUrl: "https://youtube.com/@tibyan-test",
    facebookUrl: "https://m.facebook.com/tibyan.test",
    whatsappNumber: "+12025550100",
  };
  assert.equal((await low(links)).status, 200);
  assert.deepEqual(await visitor(), Object.values(links));
  assert.equal((await low({ instagramUrl: null, whatsappNumber: null })).status, 200);
  assert.deepEqual(await visitor(), [null, links.youtubeUrl, links.facebookUrl, null]);
});

it("refuses a wrong value, and then saves nothing of the request", async () => {
  const bad = {
    supportEmail: ["support@childworld", "", "  ", 5, null],
    instagramUrl: [
      "",
      "@tibyan",
      "instagram.com/tibyan",
      "http://instagram.com/tibyan",
      "https://instagram.com",
      "https://instagram.com.evil.io/tibyan",
      "https://notinstagram.com/tibyan",
      "https://x:y@instagram.com/tibyan",
      "javascript:alert(1)//instagram.com/a",
    ],
    youtubeUrl: ["https://instagram.com/tibyan"],
    facebookUrl: ["https://youtube.com/@tibyan"],
    whatsappNumber: ["", "0790000000", "+0790000000", "+1 202 555 0100", "+1202", 12025550100],
    auditRetentionDays: [0, 29, 30.5, "", "365", null, 3651, -40],
    timeZone: ["+03:00", "Mars/Base"],
    defaultLanguage: ["fr"],
    inactiveChildMonths: [0, 13],
    adminIdleMinutes: [0, 1000, null],
    reauthMinutes: [0, 1440],
    childDataReason: ["yes"],
    adminTwoStep: ["on", null],
    siteAddress: ["tibyan", "ftp://a.io", "https://a.io/page", "https://x:y@a.io", null],
    googleClientId: ["", "nope", "a.apps.googleusercontent.com.evil.io"],
    trialDays: [-1, 91, "7", null],
    lessonMinutes: [10, 31],
    apiRateLimit: [0, 299, 1e6],
    authRateLimit: [9, 201],
    nonsense: [1],
    constructor: [1],
  };
  for (const [key, values] of Object.entries(bad))
    for (const to of values) {
      const body = await changesOf({ [key]: to, timeZone: "Asia/Amman" });
      if (key === "timeZone") body.changes.timeZone.to = to;
      const { confirmationId } = (await ask(body)).json;
      const res = await send({ ...body, confirmationId, password: PASSWORD });
      assert.equal(res.status, 400, key + " " + JSON.stringify(to));
      assert.ok(res.json.errors.some((error) => error.field === key));
    }
  assert.equal((await send({ version: 0, changes: {} })).status, 400);
  assert.equal((await low({ timeZone: "UTC" })).status, 400);
  assert.equal(await saved(), 0);
  assert.equal((await high({ auditRetentionDays: 30 })).status, 200);
});

it("never turns parental consent off", async () => {
  for (const change of [{ parentConsent: false }]) {
    assert.equal((await high(change)).status, 400);
    const only = await changesOf(change);
    assert.equal((await send(only)).status, 400);
  }
  assert.equal(await saved(), 0);
  assert.equal(await value("parentConsent"), true);
  assert.equal(await AuditEvent.countDocuments({ action: "access.denied" }), 2);
});

it("needs the password for a high-risk change, also in a mixed request", async () => {
  const values = await changesOf({ childDataReason: true, timeZone: "Asia/Amman" });
  const direct = await send(values);
  assert.deepEqual([direct.status, direct.json.error], [403, "confirmation_required"]);
  assert.equal(await AuditEvent.countDocuments({ action: "access.denied" }), 1);
  const noContext = await send({ ...values, password: PASSWORD });
  assert.equal(noContext.json.error, "confirmation_expired");
  const { confirmationId } = (await ask(values)).json;
  const wrong = await send({ ...values, confirmationId, password: "nope" });
  assert.deepEqual([wrong.json.error, wrong.json.remaining], ["wrong_password", 9]);
  assert.equal(await saved(), 0);

  assert.equal((await send({ ...values, confirmationId, password: PASSWORD })).status, 200);
  const events = await updates();
  assert.deepEqual(
    events.map((e) => [e.meta.field, e.meta.oldValue, e.meta.newValue, e.meta.method]),
    [
      ["childDataReason", "false", "true", "password"],
      ["timeZone", "UTC", "Asia/Amman", "password"],
    ],
  );
  assert.ok(events.every((e) => e.passwordConfirmedAt));
  assert.doesNotMatch(JSON.stringify(await AuditEvent.find().lean()), new RegExp(PASSWORD));
});

it("binds the confirmation to the admin, login, values and time, and uses it once", async () => {
  const values = await changesOf({ adminIdleMinutes: 60, timeZone: "Asia/Amman" });
  const { confirmationId } = (await ask(values)).json;
  const proof = { confirmationId, password: PASSWORD };
  const change = (key, next) => ({
    ...values,
    changes: { ...values.changes, [key]: { ...values.changes[key], ...next } },
  });
  const other = await makeAdmin();
  const tries = [
    [change("adminIdleMinutes", { to: 120 })],
    [change("adminIdleMinutes", { from: 30 })],
    [change("timeZone", { to: "Asia/Dubai" })],
    [change("reauthMinutes", { from: 5, to: 15 })],
    [values, other],
    [values, { token: signToken({ _id: admin.id, role: "platform_admin" }) }],
  ];
  for (const [body, who] of tries)
    assert.equal((await send({ ...body, ...proof }, who)).json.error, "confirmation_expired");
  await AdminConfirmation.updateMany({}, { expiresAt: new Date(0) });
  assert.equal((await send({ ...values, ...proof })).json.error, "confirmation_expired");
  assert.equal(await saved(), 0);
  assert.equal((await high({ adminIdleMinutes: 60 })).status, 200);
  assert.equal((await send({ ...values, ...proof })).json.error, "confirmation_expired");
});

it("never lets two admins overwrite each other, the first change ever included", async () => {
  for (const [zones, version] of [
    [["Asia/Amman", "Asia/Dubai"], 1],
    [["Asia/Riyadh", "Asia/Qatar"], 2],
  ]) {
    const other = await makeAdmin();
    const bodies = await Promise.all(zones.map((timeZone) => changesOf({ timeZone })));
    const both = await Promise.all([send(bodies[0]), send(bodies[1], other)]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
    assert.equal(both.find((r) => r.status === 409).json.error, "stale");
    assert.equal((await updates()).length, version);
    assert.equal((await get()).json.version, version);
  }
  // The right version with an old value that was never shown
  const body = await changesOf({ timeZone: "Asia/Amman" });
  body.changes.timeZone.from = "UTC";
  assert.equal((await send(body)).json.error, "stale");
  assert.equal((await updates()).length, 2);
});

it("uses a change that another server saved, on the next request", async () => {
  await PlatformSettings.create({
    version: 4,
    values: { timeZone: "Asia/Dubai", defaultLanguage: "en" },
  });
  assert.equal((await api("/platform")).json.defaultLanguage, "en");
  assert.equal(settings.timeZone, "Asia/Dubai");
  // A new account without a preference gets it. The accounts that exist keep theirs
  const before = await User.findById(admin.id);
  const parent = await registerParent();
  assert.equal((await Family.findOne({ parentId: parent.userId })).locale, "en");
  assert.equal((await User.findById(parent.userId)).preferences.locale, "en");
  assert.equal(before.preferences.locale, "ar");
});

it("does not move the hours or lessons of a teacher when the time zone changes", async () => {
  const teacher = await makeStaff("teacher");
  const hours = (windows) =>
    api("/teacher/availability", { method: "PUT", token: teacher.token, body: { windows } });
  await hours([{ weekday: 1, start: "09:00", end: "12:00" }]);
  await low({ timeZone: "Asia/Amman" });
  const again = await hours([{ weekday: 2, start: "09:00", end: "12:00" }]);
  assert.equal(again.json.timeZone, "UTC");
  assert.equal((await TeacherAvailability.findOne({ teacherId: teacher.id })).timeZone, "UTC");
  const late = await makeStaff("teacher");
  const { json } = await api("/teacher/availability", { token: late.token });
  assert.equal(json.timeZone, "Asia/Amman");
});

it("asks a teacher for a reason only while it is on, and never a parent", async () => {
  const parent = await registerParent();
  const teacher = await makeStaff("teacher");
  const child = await createChild(parent.token);
  await Child.updateOne({ _id: child._id }, { status: "active" });
  const family = await Family.findOne({ parentId: parent.userId });
  await TeacherAssignment.create({
    teacherId: teacher.id,
    childId: child._id,
    familyId: family._id,
    assignedBy: admin.id,
  });
  const base = "/teacher/children/" + child._id;
  const read = (url, who = teacher) => api(url, { token: who.token });
  const reason = (body, who = teacher) =>
    api(base + "/access", { method: "POST", token: who.token, body });
  assert.equal((await read(base)).status, 200);
  assert.equal((await read("/teacher/children")).json.children[0].reasonRequired, undefined);

  assert.equal((await high({ childDataReason: true })).status, 200);
  for (const url of [base, base + "/level-up", base + "/level-up?track=arabic"]) {
    const refused = await read(url);
    assert.deepEqual([refused.status, refused.json.error], [403, "reason_required"]);
  }
  const [locked] = (await read("/teacher/children")).json.children;
  assert.deepEqual([locked.reasonRequired, locked.current, locked.lastReview], [true, null, null]);
  assert.equal((await read(`/children/${child._id}/quran-progress`, parent)).status, 200);

  for (const body of [
    {},
    { reason: "" },
    { reason: "Preparing a lesson for Sara" },
    { reason: "child_safety", note: "Sara" },
  ])
    assert.equal((await reason(body)).status, 400);
  assert.equal((await reason({ reason: "child_safety" }, await makeStaff("teacher"))).status, 404);
  assert.equal((await reason({ reason: "lesson_preparation" })).status, 201);
  const event = await AuditEvent.findOne({ action: "child.data_accessed" }).lean();
  assert.deepEqual(
    [String(event.actorId), String(event.targetId), event.meta.reason],
    [teacher.id, child._id, "lesson_preparation"],
  );
  assert.ok(event.createdAt);
  const log = await api("/admin/audit-events?action=child.data_accessed", { token: admin.token });
  assert.equal(log.json.items[0].meta.reason, "lesson_preparation");
  assert.equal((await read(base)).status, 200);
  assert.equal((await read("/teacher/children")).json.children[0].reasonRequired, undefined);
  // For this login and for a while only
  const { token } = {
    token: signToken({ _id: teacher.id, role: "platform_admin", tokenVersion: 0 }),
  };
  assert.equal((await read(base, { token })).json.error, "reason_required");
  await ProgressAccess.updateMany({}, { expiresAt: new Date(0) });
  assert.equal((await read(base)).json.error, "reason_required");
  assert.equal((await high({ childDataReason: false })).status, 200);
  assert.equal((await read(base)).status, 200);
});

it("signs idle admins out on the server, old logins too, and for good", async () => {
  const roles = ["platform_admin", "content_admin", "reviewer"];
  const staff = await Promise.all(roles.map(makeStaff));
  const teacher = await makeStaff("teacher");
  const ping = (who) => api("/notifications", { token: who.token });
  const idle = (who, minutes) =>
    AdminSession.updateOne(sessionOf(who), { lastSeenAt: agoMinutes(minutes) });
  for (const who of [...staff, teacher]) assert.equal((await ping(who)).status, 200);
  assert.equal(await AdminSession.countDocuments({}), 3);
  for (const who of staff) await idle(who, 45);
  // No limit yet, so they are only noted as used again
  for (const who of staff) assert.equal((await ping(who)).status, 200);

  for (const who of staff) await idle(who, 45);
  assert.equal((await high({ adminIdleMinutes: 60 })).status, 200);
  assert.equal((await ping(staff[0])).status, 200);
  assert.equal((await high({ adminIdleMinutes: 30 })).status, 200);
  for (const who of staff.slice(1)) {
    const out = await ping(who);
    assert.deepEqual([out.status, out.json.error], [401, "session_idle"]);
  }
  assert.equal((await ping(staff[0])).status, 200);
  // Raising the limit does not bring an ended login back
  assert.equal((await high({ adminIdleMinutes: 120 })).status, 200);
  assert.equal((await ping(staff[1])).status, 401);
  // A login that was never used since it was made
  await AdminSession.deleteMany(sessionOf(staff[0]));
  assert.equal((await ping(staff[0])).status, 200);
  assert.equal((await ping(teacher)).status, 200);
});

it("uses the time to confirm that was in force when the confirmation started", async () => {
  const left = async () => {
    const { remainingMs } = (await ask(await changesOf({ timeZone: "Asia/Amman" }))).json;
    return Math.round(remainingMs / 60000);
  };
  assert.equal(await left(), 5);
  await AdminConfirmation.deleteMany({});
  await ask(await changesOf({ childDataReason: true }));
  const [issued] = await AdminConfirmation.find().lean();
  assert.equal((await high({ reauthMinutes: 15 })).status, 200);
  const same = await AdminConfirmation.findById(issued._id).lean();
  assert.equal(+same.expiresAt, +issued.expiresAt);
  assert.equal(await left(), 15);
  await high({ reauthMinutes: 2 });
  assert.equal(await left(), 2);
});

it("keeps the retention values without deleting anything", async () => {
  const parent = await registerParent();
  const child = await createChild(parent.token);
  const old = new Date("2015-01-01");
  await Child.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(child._id) },
    { $set: { createdAt: old, updatedAt: old } },
  );
  await AuditEvent.collection.insertOne({
    action: "user.created",
    result: "success",
    createdAt: old,
  });
  assert.equal((await high({ auditRetentionDays: 30, inactiveChildMonths: 12 })).status, 200);
  await get();
  assert.equal(await Child.countDocuments({ _id: child._id }), 1);
  assert.equal(await AuditEvent.countDocuments({ createdAt: old }), 1);
  const indexes = await AuditEvent.collection.indexes();
  assert.ok(indexes.every((index) => index.expireAfterSeconds === undefined));
});
