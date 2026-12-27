// A forgotten password (FR-AUTH-002): the code by email, and what it may not give away
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import User from "../../../src/features/accounts/models/User.js";

const { mailer, outbox } = await import("../../../src/shared/email/mailer.js");

const OLD = "Password123!"; // the one registerParent uses
const NEW = "Different456?";

describe("forgotten password", () => {
  before(startTestApp);
  after(stopTestApp);

  const post = (path, body) => api(`/auth/${path}`, { method: "POST", body });
  const login = (email, password) => post("login", { email, password });
  const mailsTo = (email) => outbox.filter((mail) => mail.to === email);
  const reset = (email, code, newPassword = NEW) =>
    post("reset-password", { email, code, newPassword });
  const wrong = (code) => (code === "000000" ? "111111" : "000000");

  // The email goes out after the answer, so wait for it. The last request is a full round trip.
  async function settle() {
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
  }
  async function askFor(email, expectedCount) {
    const res = await post("forgot-password", { email });
    assert.equal(res.status, 200);
    if (expectedCount === undefined) {
      await settle();
    } else {
      // Delivery happens after the HTTP response and can take longer on busy runners.
      const deadline = Date.now() + 5000;
      while (mailsTo(email).length < expectedCount && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      assert.equal(mailsTo(email).length, expectedCount);
    }
    return res.json;
  }
  async function codeFor(email) {
    const before = mailsTo(email).length;
    await askFor(email, before + 1);
    return mailsTo(email).at(-1).code;
  }

  it("sets a new password with the code, and signs out every device", async () => {
    const parent = await registerParent();
    const code = await codeFor(parent.email);
    assert.match(code, /^\d{6}$/);
    const res = await reset(parent.email, code);
    assert.equal(res.status, 200);
    // The person signs in with the new password: the code alone gives no login
    assert.equal("token" in res.json, false);

    assert.equal((await api("/children", { token: parent.token })).status, 401);
    assert.equal((await login(parent.email, OLD)).status, 401);
    assert.equal((await login(parent.email, NEW)).status, 200);
    // Once only
    assert.equal((await reset(parent.email, code, "Another789#")).status, 400);
  });

  it("works for a teacher, and not for staff or a suspended account", async () => {
    const emailOf = async ({ id }) => (await User.findById(id)).email;
    const teacher = await emailOf(await makeStaff("teacher"));
    assert.equal((await reset(teacher, await codeFor(teacher))).status, 200);

    const suspended = await registerParent();
    await User.updateOne({ _id: suspended.userId }, { status: "suspended" });
    for (const email of [
      await emailOf(await makeStaff("platform_admin")),
      await emailOf(await makeStaff("content_admin")),
      suspended.email,
    ]) {
      const before = mailsTo(email).length;
      await askFor(email);
      assert.equal(mailsTo(email).length, before, email);
    }
  });

  it("answers the same for an email without an account", async () => {
    const parent = await registerParent();
    const known = await askFor(parent.email, mailsTo(parent.email).length + 1);
    assert.deepEqual(await askFor("nobody@test.com"), known);
    assert.equal(mailsTo("nobody@test.com").length, 0);

    const code = mailsTo(parent.email).at(-1).code;
    const wrongCode = await reset(parent.email, wrong(code));
    const noAccount = await reset("nobody@test.com", code);
    assert.equal(wrongCode.status, 400);
    assert.deepEqual([noAccount.status, noAccount.json], [wrongCode.status, wrongCode.json]);
  });

  it("answers the same when the email cannot be sent", async () => {
    const parent = await registerParent();
    const original = mailer.sendPasswordResetEmail;
    mailer.sendPasswordResetEmail = async () => {
      throw new Error("provider is down");
    };
    try {
      await askFor(parent.email);
    } finally {
      mailer.sendPasswordResetEmail = original;
    }
  });

  it("stops after 5 wrong codes, also when they are sent at the same moment", async () => {
    const parent = await registerParent();
    const code = await codeFor(parent.email);
    await Promise.all(Array.from({ length: 8 }, () => reset(parent.email, wrong(code))));
    const user = await User.findById(parent.userId).select("+passwordResetAttempts");
    assert.equal(user.passwordResetAttempts, 5);
    assert.equal((await reset(parent.email, code)).status, 400);
    assert.equal((await login(parent.email, OLD)).status, 200);
  });

  it("refuses an expired code and one that was replaced", async () => {
    const parent = await registerParent();
    const first = await codeFor(parent.email);
    let second = await codeFor(parent.email);
    if (second === first) second = await codeFor(parent.email);
    assert.equal((await reset(parent.email, first)).status, 400);
    await User.updateOne(
      { _id: parent.userId },
      { passwordResetExpiresAt: new Date(Date.now() - 1000) },
    );
    assert.equal((await reset(parent.email, second)).status, 400);
  });

  it("does not take one account's code for another", async () => {
    const [one, two] = [await registerParent(), await registerParent()];
    const code = await codeFor(one.email);
    if ((await codeFor(two.email)) === code) return;
    assert.equal((await reset(two.email, code)).status, 400);
  });

  it("drops a code that went to an address the account no longer has", async () => {
    const parent = await registerParent({ verified: false });
    const code = await codeFor(parent.email);
    const email = "corrected@test.com";
    const moved = await api("/auth/email", {
      method: "PATCH",
      token: parent.token,
      body: { email },
    });
    assert.equal(moved.status, 200);
    assert.equal((await reset(email, code)).status, 400);
  });

  it("sends at most 5 codes an hour to one account", async () => {
    const parent = await registerParent();
    const before = mailsTo(parent.email).length;
    await Promise.all(Array.from({ length: 8 }, () => askFor(parent.email)));
    await settle();
    assert.equal(mailsTo(parent.email).length - before, 5);

    // An hour after the first one there is room for one more
    const hourAgo = new Date(Date.now() - 61 * 60 * 1000);
    await User.updateOne({ _id: parent.userId }, { $set: { "passwordResetSentAt.0": hourAgo } });
    await codeFor(parent.email);
    await askFor(parent.email);
    assert.equal(mailsTo(parent.email).length - before, 6);
  });

  it("refuses a weak password before it looks at the code", async () => {
    const parent = await registerParent();
    const code = await codeFor(parent.email);
    for (const body of [
      { email: parent.email, code },
      { email: parent.email, code, newPassword: "nocapital1!" },
      { email: parent.email, code: "123", newPassword: NEW },
      { email: parent.email, code: { $ne: "" }, newPassword: NEW },
      { email: { $ne: "" }, code, newPassword: NEW },
      { email: parent.email, code, newPassword: NEW, role: "platform_admin" },
    ]) {
      assert.equal((await post("reset-password", body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await post("forgot-password", { email: { $ne: "" } })).status, 400);
    assert.equal((await reset(parent.email, code)).status, 200, "the code was not used up");
  });

  it("is written to the audit log, and keeps only a hash of the code", async () => {
    const parent = await registerParent();
    const code = await codeFor(parent.email);
    const stored = await User.findById(parent.userId).select("+passwordResetHash");
    assert.ok(stored.passwordResetHash && !stored.passwordResetHash.includes(code));
    assert.ok(!("passwordResetHash" in stored.toJSON()));

    await reset(parent.email, code);
    const [event, ...more] = await AuditEvent.find({
      action: "account.password_reset",
      targetId: parent.userId,
    }).lean();
    assert.equal(more.length, 0);
    assert.equal(String(event.actorId), parent.userId);
    assert.ok(!JSON.stringify(event).includes(parent.email));
  });
});
