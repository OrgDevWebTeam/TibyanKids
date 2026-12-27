// Account recovery by a Platform Admin (docs/contracts/admin-account-recovery.md): the identity
// questions, the new email, then the admin's password. The parent gets in with a code sent to it.
import { it, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { confirmed, start } from "../../helpers/adminConfirmation.js";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  makeStaff,
  createChild,
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import Family from "../../../src/features/accounts/models/Family.js";
import Payment from "../../../src/features/billing/models/Payment.js";
import RecoveryCase from "../../../src/features/admin/models/RecoveryCase.js";
import SupportFlag from "../../../src/features/children/models/SupportFlag.js";
import User from "../../../src/features/accounts/models/User.js";

// Every step here is several requests from one address
process.env.API_RATE_LIMIT = "5000";
await startTestApp();
const { signToken } = await import("../../../src/shared/security/token.js");
const { mailer, outbox } = await import("../../../src/shared/email/mailer.js");
after(stopTestApp);
await RecoveryCase.init();

const PASSWORD = "Password123!";
const realMailer = { ...mailer };
const admin = await makeStaff("platform_admin");
const second = await makeStaff("platform_admin");
await User.updateMany(
  { _id: { $in: [admin.id, second.id] } },
  { passwordHash: await bcrypt.hash(PASSWORD, 4) },
);
let parent;
let child;
let email;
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
const sayEmail = (email = parent.email) => step("/identity", { check: "email", email });
const sayChild = (childName = "sara", dateOfBirth = birthday()) =>
  step("/identity", { check: "child", childName, dateOfBirth });
async function identify() {
  await step("/identity", { check: "name", matched: true });
  await sayEmail();
  await sayChild();
  return step("/identity", { check: "children", count: 1 });
}
const flagOf = (owner = admin.id) =>
  SupportFlag.create({
    targetType: "User",
    targetId: parent.userId,
    reason: "Lost access",
    description: "Call",
    priority: "low",
    creator: admin.id,
    owner,
  });
let receipts = 0;
/** A payment of the parent's family that went through. */
async function pay({
  paidWith = "Visa •••• 1234",
  paidAt = new Date("2026-11-03T22:30:00Z"),
} = {}) {
  const { _id: familyId } = await Family.findOne({ parentId: parent.userId });
  const receiptNumber = `TK-2026-${String(++receipts).padStart(6, "0")}`;
  await Payment.collection.insertOne({
    familyId,
    requestKey: receiptNumber,
    receiptNumber,
    paidAt,
    paidWith,
    status: "paid",
  });
  return receiptNumber;
}
const send = (to = email) => step("/email", { email: to });
const codeTo = (to = email) => outbox.findLast((mail) => mail.to === to)?.code;
async function toConfirm(extra) {
  assert.equal((await open(extra)).status, 201);
  assert.equal((await identify()).json.case.identity.matched, 4);
  assert.equal((await send()).json.case.newEmail, email);
}
async function confirm(email, extra = {}, who = admin) {
  const { id, version } = await now();
  return confirmed(`${base}/${id}/confirm`, {
    method: "POST",
    token: who.token,
    body: { version, userId: parent.userId, email, password: PASSWORD, ...extra },
  });
}
beforeEach(async () => {
  await Promise.all([RecoveryCase.deleteMany({}), SupportFlag.deleteMany({})]);
  await AuditEvent.collection.deleteMany({});
  parent = await registerParent();
  child = await createChild(parent.token);
  email = `recovered${++count}@test.com`;
});
afterEach(() => {
  Object.assign(mailer, realMailer);
});

it("takes no new email and changes nothing before every question matched", async () => {
  assert.equal((await open()).status, 201);
  await step("/identity", { check: "name", matched: true });
  await sayEmail();
  const { json } = await sayChild();
  assert.equal(json.case.identity.matched, 3);
  assert.deepEqual(
    json.case.identity.checks.map((c) => [c.key, c.available]),
    [
      ["name", true],
      ["email", true],
      ["child", true],
      ["children", true],
      ["payment", false],
    ],
  );
  const unpaid = await step("/identity", { check: "payment", cardDigits: "1234" });
  assert.equal(unpaid.json.error, "check_unavailable");
  assert.equal((await send()).json.error, "identity_required");
  assert.equal((await confirm(email)).json.error, "identity_required");
  await step("/identity", { check: "children", count: 1 });
  // Nor without a new email
  assert.equal((await confirm(email)).json.error, "stale");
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

it("compares private answers itself, keeps none of them and lets the caller try again", async () => {
  await open();
  assert.equal((await sayChild("Sara", "2010-01-01")).json.matched, false);
  // The whole name as it is on the profile, not a part of it or more
  await Child.updateOne({ _id: child.id }, { name: "Sara Khalil" });
  assert.equal((await sayChild("Sara")).json.matched, false);
  const { json } = await sayChild(" SÁRA  khalil");
  assert.equal(json.matched, true);
  assert.equal(json.case.account.children, null);
  assert.doesNotMatch(JSON.stringify(json), /sara|dateOfBirth/i);
  const saved = JSON.stringify(await RecoveryCase.findOne().lean());
  assert.doesNotMatch(saved, new RegExp(`sara|${birthday()}`, "i"));
  for (let i = 0; i < 6; i++) {
    const { matched } = (await step("/identity", { check: "children", count: 3 })).json;
    assert.equal(matched, false);
  }
  // Many wrong answers never lock the questions
  assert.equal((await step("/identity", { check: "children", count: 1 })).json.matched, true);
});

it("asks for the first child, and counts the children without the archived ones", async () => {
  const year = new Date().getFullYear() - 11;
  await createChild(parent.token, { name: "Omar", dateOfBirth: `${year}-01-20` });
  const archived = await createChild(parent.token, { name: "Noor" });
  await Child.updateOne({ _id: archived.id }, { status: "archived" });
  await open();
  await step("/identity", { check: "name", matched: true });
  assert.equal((await sayEmail("someone@test.com")).json.matched, false);
  assert.equal((await sayEmail(parent.email.toUpperCase())).json.matched, true);
  // A real child of the account, but not the first one
  assert.equal((await sayChild()).json.matched, false);
  assert.equal((await sayChild("Omar", `${year}-01-20`)).json.matched, true);
  assert.equal((await step("/identity", { check: "children", count: 3 })).json.matched, false);
  const { json } = await step("/identity", { check: "children", count: "2" });
  assert.equal(json.matched, true);
  // Only now, because it was one of the questions
  assert.equal(json.case.account.children, 2);
});

it("also needs a receipt with its date, or the card, from an account that paid", async () => {
  await Family.updateOne({ parentId: parent.userId }, { timeZone: "Asia/Amman" });
  const number = await pay();
  await pay({ paidWith: "PayPal (sa•••@example.com)" });
  await open();
  const { identity } = (await identify()).json.case;
  assert.deepEqual([identity.matched, identity.required], [4, 5]);
  assert.deepEqual(identity.payment, { receipt: true, card: true });
  assert.equal((await send()).json.error, "identity_required");

  const say = (answer) => step("/identity", { check: "payment", ...answer });
  for (const bad of [
    { receiptNumber: number },
    { receiptNumber: number, paidOn: "2026-11-04", cardDigits: "1234" },
    { cardDigits: "234" },
    {},
  ])
    assert.equal((await say(bad)).status, 400);
  assert.equal((await say({ receiptNumber: number, paidOn: "2026-11-09" })).json.matched, false);
  assert.equal((await say({ cardDigits: "4321" })).json.matched, false);
  // The day the family reads on its receipt: already the 4th in Amman
  const right = await say({ receiptNumber: number.toLowerCase(), paidOn: "2026-11-04" });
  assert.equal(right.json.matched, true);
  assert.equal((await say({ cardDigits: "1234" })).json.matched, true);
  const saved = JSON.stringify(await RecoveryCase.findOne().lean());
  assert.doesNotMatch(saved, new RegExp(number + "|1234"));
  assert.equal((await send()).status, 200);
});

it("cannot recover an account it knows too little about", async () => {
  await Child.updateMany({ _id: child.id }, { status: "archived" });
  await open();
  const { json } = await step("/identity", { check: "name", matched: true });
  assert.deepEqual([json.case.identity.matched, json.case.identity.required], [1, 4]);
  assert.equal((await send()).json.error, "identity_required");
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

it("is only for a lost or hacked email, and ends after an hour", async () => {
  for (const reason of ["lost_password", "other"])
    assert.equal((await open({ reason })).status, 400);
  assert.equal((await open({ reason: "account_compromised" })).status, 201);
  await identify();
  await RecoveryCase.updateOne({}, { expiresAt: new Date(0) });
  assert.equal((await now()).status, "expired");
  assert.equal((await send()).json.error, "recovery_closed");
  assert.equal((await open()).status, 201);
  assert.equal(await RecoveryCase.countDocuments({ status: "expired" }), 1);
});

it("starts from a flag only for the admin it is assigned to", async () => {
  assert.equal((await open({ flagId: "0".repeat(24) })).json.error, "flag_unavailable");
  const others = await flagOf(second.id);
  assert.equal((await open({ flagId: others.id })).json.error, "not_owner");
  const flag = await flagOf();
  assert.equal((await open({ flagId: flag.id })).json.case.flag.id, flag.id);
});

it("takes a new, free email at once, without a code", async () => {
  await open();
  await identify();
  const other = await registerParent();
  assert.equal((await send(other.email)).json.error, "email_in_use");
  assert.equal((await send(parent.email)).json.error, "same_email");
  assert.equal((await send("nope")).status, 400);
  const first = `first-${email}`;
  assert.equal((await send(first)).json.case.newEmail, first);
  // A correction, before anything changed
  assert.equal((await send()).json.case.newEmail, email);
  assert.deepEqual([codeTo(first), codeTo()], [undefined, undefined]);
  assert.equal((await confirm(first)).json.error, "stale");
  assert.equal((await User.findById(parent.userId)).email, parent.email);
  const events = JSON.stringify(await AuditEvent.find({ action: /^recovery/ }).lean());
  assert.doesNotMatch(events, /@test/);
});

it("changes the sign-in, ends old sessions and keeps the family", async () => {
  const flag = await flagOf();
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
  const { emailVerifiedAt: joinedAt } = await User.findById(parent.userId);
  await toConfirm({ flagId: flag.id });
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
  // Still the day they joined, so Revenue does not count them as new again
  assert.equal(+user.emailVerifiedAt, +joinedAt);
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

  // The owner of the old address hears about it, without the new one
  const notice = outbox.findLast((each) => each.to === parent.email);
  assert.match(notice.email.subject, /Your email address has been changed/);
  assert.ok(!notice.email.text.includes(email));

  // The parent finishes with the code in the new mailbox, once
  const mail = outbox.findLast((each) => each.to === email);
  assert.match(mail.email.subject, /Your account has been recovered/);
  assert.ok(mail.email.text.includes(`/en/recover-account#email=${encodeURIComponent(email)}`));
  const reset = { email, code: mail.code, newPassword: "Another456?" };
  assert.equal((await api("/auth/reset-password", { method: "POST", body: reset })).status, 200);
  assert.equal((await api("/auth/reset-password", { method: "POST", body: reset })).status, 400);
  const signedIn = await login(email, "Another456?");
  assert.equal(signedIn.status, 200);
  const family = await api("/children", { token: signedIn.json.token });
  assert.equal(family.json.children.length, 1);
});

it("confirms once, for this admin, session, email and account state", async () => {
  await toConfirm();
  const { id, version } = await now();
  const path = `${base}/${id}/confirm`;
  const values = { version, userId: parent.userId, email };
  const post = (body, token = admin.token) => api(path, { method: "POST", token, body });
  assert.equal((await post({ ...values, password: PASSWORD })).json.error, "confirmation_expired");
  const context = (await start(path, admin.token, values)).json.confirmationId;
  const proof = { password: PASSWORD, confirmationId: context };
  const refused = [
    post({ ...values, email: "thief@test.com", ...proof }),
    post({ ...values, userId: second.id, ...proof }),
    post({ ...values, ...proof }, second.token),
    post({ ...values, ...proof }, signToken({ _id: admin.id, role: "platform_admin" })),
  ];
  for (const each of await Promise.all(refused)) assert.equal(each.status, 409);
  assert.equal(
    (await post({ ...values, ...proof, password: "wrong" })).json.error,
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
  await toConfirm();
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
  await toConfirm();
  // Neither email has to arrive for the recovery to stand
  mailer.sendAccountRecoveredEmail = mailer.sendEmailChangedNotice = async () => {
    throw new Error("down");
  };
  const { status: code, json } = await confirm(email);
  assert.deepEqual([code, json.case.result.reset], [200, "failed"]);
  assert.equal((await now()).result.reset, "failed");

  parent = await registerParent();
  child = await createChild(parent.token);
  Object.assign(mailer, realMailer);
  email = `recovered${++count}@test.com`;
  await toConfirm();
  const { id, version } = await now();
  const stopped = await step("/stop");
  assert.equal(stopped.json.case.newEmail, null);
  const late = await confirmed(`${base}/${id}/confirm`, {
    method: "POST",
    token: admin.token,
    body: { version, userId: parent.userId, email, password: PASSWORD },
  });
  assert.equal(late.json.error, "recovery_closed");
  assert.equal((await User.findById(parent.userId)).email, parent.email);
});
