// Account recovery by a Platform Admin (docs/contracts/admin-account-recovery.md). The platform has
// no verified phone number and no SMS service: the first tests check that this stops recovery. The
// others put a phone in recoveryPhone, so the rules behind that step are tested too.
import { it, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { confirmed, start } from "../helpers/adminConfirmation.js";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  makeStaff,
  createChild,
} from "../helpers/api.js";
import AuditEvent from "../../src/Models/AuditEvent.js";
import Child from "../../src/Models/Child.js";
import RecoveryCase from "../../src/Models/RecoveryCase.js";
import SupportFlag from "../../src/Models/SupportFlag.js";
import User from "../../src/Models/User.js";

// Every step here is several requests from one address
process.env.API_RATE_LIMIT = "5000";
await startTestApp();
const { signToken } = await import("../../src/utils/token.js");
const { recoveryPhone } = await import("../../src/services/recoveryPhone.js");
const { mailer, outbox } = await import("../../src/utils/mailer.js");
after(stopTestApp);
await RecoveryCase.init();

const PASSWORD = "Password123!";
const PHONE = "+962790000041";
const unavailable = { ...recoveryPhone };
const realMailer = { ...mailer };
const admin = await makeStaff("platform_admin");
const second = await makeStaff("platform_admin");
await User.updateMany(
  { _id: { $in: [admin.id, second.id] } },
  { passwordHash: await bcrypt.hash(PASSWORD, 4) },
);
let parent;
let child;
let sms;
let count = 0;
const base = "/admin/recovery";
const post = (path, body, who = admin) =>
  api(base + path, { method: "POST", token: who.token, body });
const status = (who = admin) => api(`${base}?userId=${parent.userId}`, { token: who.token });
const open = (extra = {}, who) =>
  post("", { userId: parent.userId, source: "phone", reason: "lost_email", ...extra }, who);
/** The case as it is now. */
const now = async () => (await status()).json.case;
async function step(path, body = {}) {
  const { id, version } = await now();
  return post(`/${id}${path}`, { version, ...body });
}
const birthday = () => child.dateOfBirth.slice(0, 10);
const sayChild = (firstName = "sara", dateOfBirth = birthday()) =>
  step("/identity", { check: "child", firstName, dateOfBirth });
async function identify() {
  await step("/identity", { check: "name", matched: true });
  await sayChild();
  return step("/identity", { check: "phone", lastDigits: "41" });
}
async function toEmail(extra) {
  assert.equal((await open(extra)).status, 201);
  assert.equal((await identify()).json.case.identity.matched, 3);
  assert.equal((await step("/sms")).status, 200);
  assert.equal((await step("/sms/verify", { code: sms.at(-1).code })).json.verified, true);
}
async function toConfirm(extra) {
  await toEmail(extra);
  const email = `recovered${++count}@test.com`;
  assert.equal((await step("/email", { email })).status, 200);
  const { code } = outbox.findLast((mail) => mail.to === email);
  assert.equal((await step("/email/verify", { code })).json.verified, true);
  return email;
}
async function confirm(email, extra = {}, who = admin) {
  const { id, version } = await now();
  return confirmed(`${base}/${id}/confirm`, {
    method: "POST",
    token: who.token,
    body: { version, userId: parent.userId, email, password: PASSWORD, ...extra },
  });
}
const wrong = () => (sms.at(-1).code === "0000" ? "1111" : "0000");
const allowResend = () =>
  RecoveryCase.collection.updateMany({}, [
    { $set: { "sms.sentAt": [new Date(Date.now() - 2 * 60000)] } },
  ]);

beforeEach(async () => {
  await Promise.all([RecoveryCase.deleteMany({}), SupportFlag.deleteMany({})]);
  await AuditEvent.collection.deleteMany({});
  parent = await registerParent();
  child = await createChild(parent.token);
  sms = [];
  Object.assign(recoveryPhone, {
    ready: true,
    find: async () => PHONE,
    send: async (message) => void sms.push(message),
  });
});
afterEach(() => {
  Object.assign(recoveryPhone, unavailable);
  Object.assign(mailer, realMailer);
});

it("as shipped, cannot reach three matches, send a code or change the account", async () => {
  Object.assign(recoveryPhone, unavailable);
  assert.equal((await open()).status, 201);
  await step("/identity", { check: "name", matched: true });
  const { json } = await sayChild();
  assert.equal(json.case.identity.matched, 2);
  assert.deepEqual(
    json.case.identity.checks.map((c) => c.available),
    [true, true, false, false],
  );
  for (const body of [{ check: "phone", lastDigits: "41" }, { check: "school" }]) {
    const refused = await step("/identity", body);
    assert.equal(refused.json.error, "check_unavailable");
  }
  assert.equal((await step("/sms")).json.error, "identity_required");
  // Even with three matches in the database
  await RecoveryCase.updateOne({}, { matched: ["name", "child", "phone"] });
  assert.equal((await step("/sms")).json.error, "sms_unavailable");
  assert.equal((await step("/email", { email: "x@test.com" })).json.error, "verification_required");
  assert.equal((await confirm("x@test.com")).json.error, "verification_required");
  assert.equal((await api("/children", { token: parent.token })).status, 200);
});

it("is for platform admins, and only for active verified parents", async () => {
  for (const role of ["reviewer", "content_admin", "teacher"]) {
    const who = await makeStaff(role);
    assert.equal((await status(who)).status, 403);
    assert.equal((await open({}, who)).status, 403);
  }
  assert.equal((await api(base)).status, 401);
  for (const userId of [second.id, (await makeStaff("teacher")).id])
    assert.equal((await open({ userId })).json.error, "not_eligible");
  const pending = await registerParent({ verified: false });
  assert.equal((await open({ userId: pending.userId })).json.error, "not_eligible");
  await User.updateOne({ _id: parent.userId }, { status: "suspended" });
  assert.equal((await open()).json.error, "not_eligible");
  assert.equal((await status()).json.eligible, false);
});

it("compares private answers itself, keeps none of them and limits wrong ones", async () => {
  await open();
  assert.equal((await step("/sms")).json.error, "identity_required");
  assert.equal((await sayChild("Sara", "2010-01-01")).json.matched, false);
  const { json } = await sayChild(" SÁRA Khalil");
  assert.equal(json.matched, true);
  assert.equal(json.case.sms.ending, null);
  assert.doesNotMatch(JSON.stringify(json), /sara|dateOfBirth|9627/i);
  const saved = JSON.stringify(await RecoveryCase.findOne().lean());
  assert.doesNotMatch(saved, new RegExp(`sara|${birthday()}|9627`, "i"));
  const phone = await step("/identity", { check: "phone", lastDigits: "41" });
  assert.equal(phone.json.case.sms.ending, "41");
  for (let i = 0; i < 4; i++) await step("/identity", { check: "phone", lastDigits: "00" });
  assert.equal((await sayChild()).json.error, "too_many_answers");
  // Starting again does not give new answers
  await step("/stop");
  await open();
  assert.equal((await sayChild()).json.error, "too_many_answers");
});

it("has one open case for an account, and a stale page changes nothing", async () => {
  const made = await Promise.all([open(), open({}, second)]);
  assert.deepEqual(made.map((r) => r.status).sort(), [201, 409]);
  const { id, version } = await now();
  const both = await Promise.all(
    [true, false].map((matched) =>
      post(`/${id}/identity`, { version, check: "name", matched }, matched ? admin : second),
    ),
  );
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
});

it("sends only to the phone on file, uses a code once and never saves or logs it", async () => {
  await open();
  await identify();
  assert.equal((await step("/sms", { phone: "+10000000000" })).status, 400);
  await step("/sms");
  const { to, code } = sms[0];
  assert.equal(to, PHONE);
  assert.match(code, /^\d{4}$/);
  assert.equal((await step("/sms")).json.error, "wait_to_resend");
  const saved = await RecoveryCase.collection.findOne({});
  assert.match(saved.sms.hash, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify((await now()).sms), /hash/);
  assert.equal((await step("/sms/verify", { code })).json.verified, true);
  assert.equal((await step("/sms/verify", { code })).json.error, "code_expired");
  assert.equal((await step("/sms")).json.error, "step_done");
  const events = JSON.stringify(await AuditEvent.find({ action: /^recovery/ }).lean());
  assert.doesNotMatch(events, new RegExp(`"${code}"|9627|@test`));
});

it("refuses an expired code, a replaced one and an expired case", async () => {
  await open();
  await identify();
  await step("/sms");
  await RecoveryCase.updateOne({}, { "sms.expiresAt": new Date(0) });
  assert.equal((await step("/sms/verify", { code: sms[0].code })).json.error, "code_expired");
  await allowResend();
  await step("/sms");
  if (sms[0].code !== sms[1].code)
    assert.equal((await step("/sms/verify", { code: sms[0].code })).json.verified, false);
  await RecoveryCase.updateOne({}, { expiresAt: new Date(0) });
  assert.equal((await now()).status, "expired");
  assert.equal((await step("/sms/verify", { code: sms[1].code })).json.error, "recovery_closed");
  assert.equal((await open()).status, 201);
  assert.equal(await RecoveryCase.countDocuments({ status: "expired" }), 1);
});

it("pauses recovery for a day after three wrong codes, with one flag and normal sign-in", async () => {
  await open();
  await identify();
  await step("/sms");
  assert.equal((await step("/sms/verify", { code: wrong() })).json.case.sms.attemptsLeft, 2);
  // Neither a new code nor a new case gives new attempts
  await allowResend();
  await step("/sms");
  await step("/sms/verify", { code: wrong() });
  await step("/stop");
  await open();
  await identify();
  await allowResend();
  await step("/sms");
  const { json } = await step("/sms/verify", { code: wrong() });
  assert.equal(json.verified, false);
  assert.equal(json.case.status, "verification_failed");
  assert.ok(Date.parse(json.case.pausedUntil) > Date.now() + 23 * 3600000);
  assert.equal(await SupportFlag.countDocuments({ targetId: parent.userId }), 1);
  assert.equal(json.case.flag.status, "open");
  assert.equal(await AuditEvent.countDocuments({ action: "recovery.verification_failed" }), 1);

  assert.equal((await step("/sms/verify", { code: sms.at(-1).code })).status, 409);
  assert.equal((await step("/stop")).json.case.status, "stopped");
  assert.equal((await open()).json.error, "recovery_paused");
  const login = await api("/auth/login", {
    method: "POST",
    body: { email: parent.email, password: PASSWORD },
  });
  assert.equal(login.status, 200);
  assert.equal((await api("/children", { token: parent.token })).status, 200);
});

it("uses the flag the case came from when verification fails", async () => {
  const flag = await SupportFlag.create({
    targetType: "User",
    targetId: parent.userId,
    reason: "Lost access",
    description: "Call",
    priority: "low",
    creator: admin.id,
  });
  assert.equal((await open({ flagId: "0".repeat(24) })).json.error, "flag_unavailable");
  await open({ flagId: flag.id });
  await identify();
  await step("/sms");
  let last;
  for (let i = 0; i < 3; i++) last = await step("/sms/verify", { code: wrong() });
  assert.equal(last.json.case.flag.id, flag.id);
  assert.equal(await SupportFlag.countDocuments(), 1);
});

it("needs a new, free mailbox that the caller can open", async () => {
  await toEmail();
  const other = await registerParent();
  assert.equal((await step("/email", { email: other.email })).json.error, "email_in_use");
  assert.equal((await step("/email", { email: parent.email })).json.error, "same_email");
  assert.equal((await step("/email", { email: "nope" })).status, 400);
  mailer.sendRecoveryEmailCode = async () => {
    throw new Error("down");
  };
  const failed = await step("/email", { email: "first@test.com" });
  assert.deepEqual([failed.status, failed.json.error], [503, "delivery_failed"]);
  assert.equal((await step("/email/verify", { code: "000000" })).json.error, "code_expired");
  assert.equal((await confirm("first@test.com")).json.error, "verification_required");
  assert.equal((await User.findById(parent.userId)).email, parent.email);
});

it("changes the sign-in, ends old sessions and keeps the family", async () => {
  const flag = await SupportFlag.create({
    targetType: "User",
    targetId: parent.userId,
    reason: "Lost access",
    description: "Call",
    priority: "low",
    creator: admin.id,
  });
  await User.updateOne(
    { _id: parent.userId },
    {
      googleId: "old-google",
      emailChangeTo: "someone@test.com",
      emailChangeHash: "hash",
      emailChangeExpiresAt: new Date(Date.now() + 600000),
    },
  );
  const before = await Child.findById(child.id).lean();
  const email = await toConfirm({ flagId: flag.id });
  assert.equal((await confirm(email)).json.error, "note_required");
  const { status: code, json } = await confirm(email, { note: "Caller verified" });
  assert.equal(code, 200);
  assert.equal(json.case.status, "completed");
  assert.equal(json.case.account.email, email);
  assert.deepEqual(
    [json.case.result.reset, json.case.result.flagResolved, json.case.result.by],
    ["sent", true, "platform_admin"],
  );
  const user = await User.findById(parent.userId).select(
    "+passwordHash +googleId +emailChangeTo +emailChangeHash",
  );
  assert.equal(user.googleId, undefined);
  // An email change that was waiting for its code is forgotten
  assert.deepEqual([user.emailChangeTo, user.emailChangeHash], [undefined, undefined]);
  assert.equal(await bcrypt.compare(PASSWORD, user.passwordHash), false);
  assert.equal((await api("/children", { token: parent.token })).status, 401);
  const login = (address, password) =>
    api("/auth/login", { method: "POST", body: { email: address, password } });
  assert.equal((await login(parent.email, PASSWORD)).status, 401);
  assert.deepEqual(await Child.findById(child.id).lean(), before);

  const resolved = await SupportFlag.findById(flag.id).select("+resolution");
  assert.equal(resolved.resolution.outcome, "account_recovered");
  const event = await AuditEvent.findById(json.auditId).lean();
  assert.equal(event.action, "recovery.completed");
  assert.ok(event.passwordConfirmedAt);
  assert.doesNotMatch(JSON.stringify(event), /@|Caller/);
  assert.equal((await RecoveryCase.findOne()).newEmail, undefined);

  // The parent finishes with the platform's own reset code, once
  const reset = { email, code: outbox.at(-1).code, newPassword: "Another456?" };
  assert.equal((await api("/auth/reset-password", { method: "POST", body: reset })).status, 200);
  assert.equal((await api("/auth/reset-password", { method: "POST", body: reset })).status, 400);
  const signedIn = await login(email, "Another456?");
  assert.equal(signedIn.status, 200);
  const family = await api("/children", { token: signedIn.json.token });
  assert.equal(family.json.children.length, 1);
});

it("confirms once, for this admin, session, email and account state", async () => {
  const email = await toConfirm();
  const { id, version } = await now();
  const path = `${base}/${id}/confirm`;
  const values = { version, userId: parent.userId, email };
  const send = (body, token = admin.token) => api(path, { method: "POST", token, body });
  assert.equal((await send({ ...values, password: PASSWORD })).json.error, "confirmation_expired");
  const context = (await start(path, admin.token, values)).json.confirmationId;
  const proof = { password: PASSWORD, confirmationId: context };
  const refused = [
    send({ ...values, email: "thief@test.com", ...proof }),
    send({ ...values, userId: second.id, ...proof }),
    send({ ...values, ...proof }, second.token),
    send({ ...values, ...proof }, signToken({ _id: admin.id, role: "platform_admin" })),
  ];
  for (const each of await Promise.all(refused)) assert.equal(each.status, 409);
  assert.equal(
    (await send({ ...values, ...proof, password: "wrong" })).json.error,
    "wrong_password",
  );
  assert.equal((await User.findById(parent.userId)).email, parent.email);

  const both = await Promise.all([confirm(email), confirm(email, {}, second)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal(await AuditEvent.countDocuments({ action: "recovery.completed" }), 1);
  assert.equal((await User.findById(parent.userId)).tokenVersion, 1);
  assert.equal((await confirm(email)).json.error, "recovery_closed");
});

it("stops when the account changed or the new email was taken meanwhile", async () => {
  const email = await toConfirm();
  await User.updateOne({ _id: admin.id }, { $set: { name: "platform_admin" } });
  const other = await registerParent();
  await User.updateOne({ _id: other.userId }, { email });
  assert.equal((await confirm(email)).json.error, "email_in_use");
  await User.updateOne({ _id: parent.userId }, { $inc: { tokenVersion: 1 } });
  assert.equal((await confirm(email)).json.error, "account_changed");
  assert.equal((await now()).status, "active");
  assert.equal((await User.findById(parent.userId)).email, parent.email);
});

it("says when the reset email was not sent, and cancelling keeps the account", async () => {
  const email = await toConfirm();
  mailer.sendPasswordResetEmail = async () => {
    throw new Error("down");
  };
  const { status: code, json } = await confirm(email);
  assert.deepEqual([code, json.case.result.reset], [200, "failed"]);
  assert.equal((await now()).result.reset, "failed");

  parent = await registerParent();
  child = await createChild(parent.token);
  const next = await toConfirm();
  const { id, version } = await now();
  const stopped = await step("/stop");
  assert.equal(stopped.json.case.newEmail, null);
  const late = await confirmed(`${base}/${id}/confirm`, {
    method: "POST",
    token: admin.token,
    body: { version, userId: parent.userId, email: next, password: PASSWORD },
  });
  assert.equal(late.json.error, "recovery_closed");
  assert.equal((await User.findById(parent.userId)).email, parent.email);
});
