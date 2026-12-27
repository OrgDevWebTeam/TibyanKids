// An admin's sign-in in two steps: the password, then a code by email (docs/contracts/admin-two-step.md)
import { it, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";
import AdminCode from "../../../src/features/admin/models/AdminCode.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import { AdminAttempts } from "../../../src/features/admin/models/AdminConfirmation.js";
import PlatformSettings from "../../../src/shared/models/PlatformSettings.js";
import User from "../../../src/features/accounts/models/User.js";

await startTestApp();
after(stopTestApp);
const { mailer, outbox } = await import("../../../src/shared/email/mailer.js");
const PASSWORD = "Password123!";
const passwordHash = await bcrypt.hash(PASSWORD, 4);

let admin;
async function make(role) {
  const made = await makeStaff(role);
  const { email } = await User.findByIdAndUpdate(made.id, { passwordHash }).lean();
  return { ...made, email };
}
const post = (path, body, token) => api(path, { method: "POST", token, body });
const login = (who = admin, password = PASSWORD) =>
  post("/auth/login", { email: who.email, password });
const verify = (challenge, code) => post("/auth/login/verify", { challenge, code });
const lastCode = (who = admin) => outbox.findLast((mail) => mail.to === who.email).code;
const wrongFor = (code) => (code === "000000" ? "000001" : "000000");
const turnOn = () =>
  PlatformSettings.updateOne(
    { _id: "platform" },
    { $set: { version: 1, values: { adminTwoStep: true } } },
    { upsert: true },
  );
async function change(to) {
  const { version, settings } = (await api("/admin/settings", { token: admin.token })).json;
  const values = {
    version,
    changes: { adminTwoStep: { from: settings.adminTwoStep.value, to } },
  };
  const { confirmationId } = (
    await post("/admin/reauthentication", { path: "/settings", values }, admin.token)
  ).json;
  return post("/admin/settings", { ...values, confirmationId, password: PASSWORD }, admin.token);
}

beforeEach(async () => {
  for (const Model of [PlatformSettings, AdminCode, AdminAttempts]) await Model.deleteMany({});
  await AuditEvent.collection.deleteMany({});
  outbox.length = 0;
  admin = await make("platform_admin");
});

it("asks nobody for a code while it is off", async () => {
  const { status, json } = await login();
  assert.equal(status, 200);
  assert.ok(json.token);
  assert.equal(outbox.length, 0);
});

it("gives an admin a token only for the password and the code", async () => {
  await turnOn();
  for (const role of ["platform_admin", "content_admin", "reviewer"]) {
    const who = await make(role);
    assert.equal((await login(who, "wrong")).status, 401);
    assert.ok(!outbox.some((mail) => mail.to === who.email));
    const first = await login(who);
    assert.equal(first.status, 200);
    assert.equal(first.json.token, undefined);
    assert.equal(first.json.user, undefined);
    assert.ok(!JSON.stringify(first.json).includes(who.email));
    const code = lastCode(who);
    assert.match(code, /^\d{6}$/);
    assert.ok(!JSON.stringify(first.json).includes(code));

    const { challenge } = first.json.twoStep;
    const done = await verify(challenge, code);
    assert.equal(done.status, 200);
    assert.equal(done.json.user.role, role);
    assert.equal((await api("/auth/login/verify", { method: "POST" })).status, 400);
    // Once only
    assert.equal((await verify(challenge, code)).json.error, "code_expired");
  }
  const signedIn = await AuditEvent.find({ action: "account.signed_in" }).lean();
  assert.deepEqual(
    signedIn.map((event) => event.meta.method),
    Array(3).fill("password_and_code"),
  );
  assert.doesNotMatch(
    JSON.stringify(await AdminCode.find().lean()),
    new RegExp(`"${outbox.at(-1).code}"`),
  );
});

it("does not ask parents and teachers", async () => {
  await turnOn();
  const parent = await registerParent();
  assert.ok((await login(parent)).json.token);
  assert.ok((await login(await make("teacher"))).json.token);
});

it("stops after five wrong codes, and a new code works", async () => {
  await turnOn();
  const { challenge } = (await login()).json.twoStep;
  const code = lastCode();
  for (const left of [4, 3, 2, 1]) {
    const { status, json } = await verify(challenge, wrongFor(code));
    assert.deepEqual([status, json.error, json.attemptsLeft], [400, "wrong_code", left]);
  }
  assert.equal((await verify(challenge, wrongFor(code))).json.error, "code_expired");
  assert.equal((await verify(challenge, code)).json.error, "code_expired");
  assert.equal(await AuditEvent.countDocuments({ "meta.reason": "wrong_code" }), 6);

  assert.equal((await post("/auth/login/resend", { challenge })).status, 200);
  assert.ok((await verify(challenge, lastCode())).json.token);
});

it("lets only one of many tries at the same moment count as the right one", async () => {
  await turnOn();
  const { challenge } = (await login()).json.twoStep;
  const code = lastCode();
  const all = await Promise.all(Array.from({ length: 5 }, () => verify(challenge, code)));
  assert.equal(all.filter(({ status }) => status === 200).length, 1);
});

it("limits the codes of one account, also when they are asked for together", async () => {
  await turnOn();
  const all = await Promise.all(Array.from({ length: 8 }, () => login()));
  assert.ok(all.filter(({ status }) => status === 200).length <= 5);
  assert.ok(outbox.length <= 5);
  for (let i = 0; i < 6; i += 1) await login();
  const { status, json } = await login();
  assert.deepEqual([status, json.error], [429, "too_many_codes"]);
  assert.equal(outbox.length, 5);
  await AdminCode.updateMany({}, { $set: { sentAt: Array(5).fill(new Date(0)) } });
  assert.equal((await login()).status, 200);
});

it("refuses an old code, an old sign-in and an account that changed", async () => {
  await turnOn();
  const { challenge } = (await login()).json.twoStep;
  await AdminCode.updateMany({}, { codeUntil: new Date(0) });
  assert.equal((await verify(challenge, lastCode())).json.error, "code_expired");
  await AdminCode.updateMany({}, { challengeUntil: new Date(0) });
  assert.equal((await post("/auth/login/resend", { challenge })).json.error, "sign_in_again");

  for (const update of [
    { status: "suspended" },
    { $inc: { tokenVersion: 1 } },
    { role: "parent" },
  ]) {
    const who = await make("platform_admin");
    const next = (await login(who)).json.twoStep.challenge;
    await User.updateOne({ _id: who.id }, update);
    const { status, json } = await verify(next, lastCode(who));
    assert.deepEqual([status, json.error, json.token], [400, "sign_in_again", undefined]);
  }
});

it("says when the code could not be sent", async (t) => {
  await turnOn();
  t.mock.method(mailer, "sendAdminCodeEmail", async () => {
    throw new Error("Resend took too long");
  });
  t.mock.method(console, "error", () => {});
  const { status, json } = await login();
  assert.deepEqual([status, json.error, json.token], [503, "code_not_sent", undefined]);
});

it("is turned on only by an admin whom a code reached", async () => {
  assert.deepEqual(
    [(await change(true)).status, (await change(true)).json.error],
    [409, "two_step_unconfirmed"],
  );
  assert.equal((await api("/admin/two-step", { token: admin.token })).json.confirmed, false);
  assert.equal((await post("/admin/two-step/code", undefined, admin.token)).status, 200);
  const code = lastCode();
  const confirm = (value) => post("/admin/two-step/confirm", { code: value }, admin.token);
  assert.equal((await confirm(wrongFor(code))).json.error, "wrong_code");
  assert.equal((await confirm(code)).json.confirmed, true);
  assert.equal((await change(true)).status, 200);
  assert.ok((await login()).json.twoStep);

  // Another address has to be confirmed again
  await User.updateOne({ _id: admin.id }, { email: `new-${admin.email}` });
  assert.equal((await api("/admin/two-step", { token: admin.token })).json.confirmed, false);
  assert.equal((await change(false)).status, 200);
  assert.equal((await change(true)).status, 409);
});

it("counts the admins no email can reach, for platform admins only", async () => {
  const before = (await api("/admin/two-step", { token: admin.token })).json.unreachable;
  const other = await make("reviewer");
  await User.updateOne({ _id: other.id }, { email: "someone@site.test" });
  const { json } = await api("/admin/two-step", { token: admin.token });
  assert.equal(json.unreachable, before + 1);
  assert.equal((await api("/admin/two-step", { token: other.token })).status, 403);
  assert.equal((await post("/admin/two-step/code", undefined, other.token)).status, 403);
});
