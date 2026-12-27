import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import User from "../../../src/features/accounts/models/User.js";
import Family from "../../../src/features/accounts/models/Family.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import { startTestApp, stopTestApp, api, registerParent } from "../../helpers/api.js";

// Loaded after the test helper, because the mailer reads the settings the helper sets.
const { mailer, outbox } = await import("../../../src/shared/email/mailer.js");

let counter = 0;
const newAddress = () => {
  counter += 1;
  return `changed${counter}@test.com`;
};

const lastCode = (email) => outbox.findLast((m) => m.to === email)?.code;
const change = (token, email) => api("/auth/email", { method: "PATCH", token, body: { email } });
const verify = (token, code) =>
  api("/auth/verify-email-code", { method: "POST", token, body: { code } });

describe("changing the email before it is verified", () => {
  before(startTestApp);
  after(stopTestApp);

  it("keeps the same account, family and sign-in, and sends a new code to the new address", async () => {
    const p = await registerParent({ verified: false });
    const familyBefore = await Family.findOne({ parentId: p.userId });
    const email = newAddress();

    const res = await change(p.token, email);
    assert.equal(res.status, 200);
    assert.equal(res.json.user.id, p.userId);
    assert.equal(res.json.user.email, email);

    const user = await User.findById(p.userId);
    assert.equal(user.email, email);
    assert.equal(user.emailVerifiedAt, null);
    assert.equal(await User.exists({ email: p.email }), null);

    const familyAfter = await Family.findOne({ parentId: p.userId });
    assert.equal(String(familyAfter._id), String(familyBefore._id));
    assert.equal(String(familyAfter._id), p.familyId);

    // The same sign-in token still works, and the new code verifies the account
    assert.equal((await verify(p.token, lastCode(email))).status, 200);

    // The parent signs in with the new address, not the old one
    const login = (address) =>
      api("/auth/login", { method: "POST", body: { email: address, password: "Password123!" } });
    assert.equal((await login(email)).status, 200);
    assert.equal((await login(p.email)).status, 401);
  });

  it("the code sent to the old address no longer works", async () => {
    const p = await registerParent({ verified: false });
    const oldCode = lastCode(p.email);
    const email = newAddress();
    assert.equal((await change(p.token, email)).status, 200);

    if (lastCode(email) !== oldCode) {
      assert.equal((await verify(p.token, oldCode)).status, 400);
    }
    assert.equal((await verify(p.token, lastCode(email))).status, 200);
  });

  it("starts the attempts and the clock again", async () => {
    const p = await registerParent({ verified: false });
    const code = lastCode(p.email);
    const wrong = String((Number(code) + 1) % 10000).padStart(4, "0");
    for (let i = 0; i < 5; i += 1) await verify(p.token, wrong);

    const email = newAddress();
    assert.equal((await change(p.token, email)).status, 200);
    const user = await User.findById(p.userId).select(
      "+verificationAttempts +verificationCodeExpiresAt",
    );
    assert.equal(user.verificationAttempts, 0);
    assert.ok(user.verificationCodeExpiresAt > new Date(Date.now() + 9 * 60000));
  });

  it("refuses an email another account uses (409), with any capitals or spaces", async () => {
    const other = await registerParent({ verified: false });
    const p = await registerParent({ verified: false });

    for (const email of [other.email, ` ${other.email.toUpperCase()} `]) {
      const res = await change(p.token, email);
      assert.equal(res.status, 409, email);
    }
    assert.equal((await User.findById(p.userId)).email, p.email);
  });

  it("refuses an account that is already verified (409)", async () => {
    const p = await registerParent();

    const res = await change(p.token, newAddress());
    assert.equal(res.status, 409);
    assert.equal((await User.findById(p.userId)).email, p.email);
  });

  it("refuses the same address it already has", async () => {
    const p = await registerParent({ verified: false });

    assert.equal((await change(p.token, p.email)).status, 400);
  });

  it("needs a signed-in account and a valid email", async () => {
    assert.equal(
      (await api("/auth/email", { method: "PATCH", body: { email: newAddress() } })).status,
      401,
    );

    // Each try uses its own account: the per-account limit counts refused requests too
    for (const body of [
      {},
      { email: "not-an-email" },
      { email: 5 },
      { email: { $ne: "" } },
      { email: ["a@test.com"] },
      { email: newAddress(), name: "x" },
    ]) {
      const p = await registerParent({ verified: false });
      const res = await api("/auth/email", { method: "PATCH", token: p.token, body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
  });

  it("writes an audit event without the addresses", async () => {
    const p = await registerParent({ verified: false });
    const email = newAddress();
    assert.equal((await change(p.token, email)).status, 200);

    const events = await AuditEvent.find({ action: "account.email_changed", actorId: p.userId });
    assert.equal(events.length, 1);
    assert.equal(String(events[0].targetId), p.userId);
    const text = JSON.stringify(events[0]);
    assert.equal(text.includes(email), false);
    assert.equal(text.includes(p.email), false);
  });

  it("answers 503 when the code cannot be sent, and the parent can ask again", async (t) => {
    const p = await registerParent({ verified: false });
    const email = newAddress();
    t.mock.method(mailer, "sendVerificationEmail", async () => {
      throw new Error("provider down");
    });

    assert.equal((await change(p.token, email)).status, 503);
    assert.equal((await User.findById(p.userId)).email, email);

    t.mock.restoreAll();
    assert.equal(
      (await api("/auth/resend-verification", { method: "POST", token: p.token })).status,
      200,
    );
    assert.equal((await verify(p.token, lastCode(email))).status, 200);
  });

  it("allows 5 changes an hour for one account", async () => {
    const p = await registerParent({ verified: false });
    for (let i = 0; i < 5; i += 1) {
      assert.equal((await change(p.token, newAddress())).status, 200);
    }
    assert.equal((await change(p.token, newAddress())).status, 429);

    // Another account is not slowed down
    const other = await registerParent({ verified: false });
    assert.equal((await change(other.token, newAddress())).status, 200);
  });
});
