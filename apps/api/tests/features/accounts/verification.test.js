import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import User from "../../../src/features/accounts/models/User.js";
import { startTestApp, stopTestApp, api, createChild } from "../../helpers/api.js";

// Loaded after the test helper, because the mailer reads the settings the helper sets.
const { outbox } = await import("../../../src/shared/email/mailer.js");

let counter = 0;

const lastCode = (email) => outbox.findLast((m) => m.to === email).code;

/** Registers a parent and returns the login token and the emailed code. */
async function newParent() {
  counter += 1;
  const email = `verify${counter}@test.com`;
  const res = await api("/auth/register", {
    method: "POST",
    body: { name: "Parent", email, password: "Password123!", policyVersion: "v1" },
  });
  return { email, jwt: res.json.token, code: lastCode(email) };
}

const verify = (jwt, code) =>
  api("/auth/verify-email-code", { method: "POST", token: jwt, body: { code } });
const resend = (jwt) => api("/auth/resend-verification", { method: "POST", token: jwt });

// A code that is not the right one
const wrong = (code) => String((Number(code) + 1) % 10000).padStart(4, "0");

const stored = (email) =>
  User.findOne({ email }).select(
    "+verificationCodeHash +verificationCodeExpiresAt +verificationAttempts",
  );

// Sends new codes until one differs from `old`. The same 4 digits come back 1 time in 10,000.
async function newCode(p) {
  for (;;) {
    assert.equal((await resend(p.jwt)).status, 200);
    const code = lastCode(p.email);
    if (code !== p.code) return code;
  }
}

describe("email verification by code (FR-AUTH-001)", () => {
  before(startTestApp);
  after(stopTestApp);

  it("verifies the parent with the right code and removes the code", async () => {
    const p = await newParent();
    const res = await verify(p.jwt, p.code);
    assert.equal(res.status, 200);

    const user = await stored(p.email);
    assert.ok(user.emailVerifiedAt instanceof Date);
    assert.equal(user.verificationCodeHash, undefined);
    assert.equal(user.verificationCodeExpiresAt, undefined);
    assert.equal(user.verificationAttempts, undefined);

    // Verified parents can add a child
    assert.ok((await createChild(p.jwt)).id);
  });

  it("refuses a wrong code, says how many tries are left, and the right one still works", async () => {
    const p = await newParent();
    const res = await verify(p.jwt, wrong(p.code));
    assert.equal(res.status, 400);
    assert.equal(res.json.message, "Wrong code");
    assert.equal(res.json.attemptsLeft, 4);
    assert.equal((await stored(p.email)).emailVerifiedAt, null);

    assert.equal((await verify(p.jwt, p.code)).status, 200);
  });

  it("refuses an expired code, and the parent stays unverified", async () => {
    const p = await newParent();
    await User.updateOne(
      { email: p.email },
      { verificationCodeExpiresAt: new Date(Date.now() - 1000) },
    );

    const res = await verify(p.jwt, p.code);
    assert.equal(res.status, 400);
    assert.match(res.json.message, /expired/);
    assert.equal((await stored(p.email)).emailVerifiedAt, null);
  });

  it("allows 5 attempts, then refuses even the right code", async () => {
    const p = await newParent();
    for (let left = 4; left >= 0; left -= 1) {
      const res = await verify(p.jwt, wrong(p.code));
      assert.equal(res.status, 400);
      assert.equal(res.json.attemptsLeft, left);
    }

    const res = await verify(p.jwt, p.code);
    assert.equal(res.status, 400);
    assert.match(res.json.message, /Too many/);
    assert.equal((await stored(p.email)).emailVerifiedAt, null);
  });

  it("counts guesses sent at the same moment, so no more than 5 are checked", async () => {
    const p = await newParent();
    const answers = await Promise.all(
      Array.from({ length: 12 }, () => verify(p.jwt, wrong(p.code))),
    );

    assert.ok(answers.every((res) => res.status === 400));
    assert.equal(answers.filter((res) => res.json.message === "Wrong code").length, 4);
    assert.equal((await stored(p.email)).verificationAttempts, 5);
  });

  it("a code works only once", async () => {
    const p = await newParent();
    assert.equal((await verify(p.jwt, p.code)).status, 200);
    assert.equal((await verify(p.jwt, p.code)).status, 409);
  });

  it("a code works only for the account it was sent to", async () => {
    const a = await newParent();
    const b = await newParent();
    if (a.code === b.code) b.code = await newCode(b);

    assert.equal((await verify(b.jwt, a.code)).status, 400);
    assert.equal((await stored(b.email)).emailVerifiedAt, null);
  });

  it("needs a signed-in account", async () => {
    const p = await newParent();
    const res = await api("/auth/verify-email-code", { method: "POST", body: { code: p.code } });
    assert.equal(res.status, 401);
  });

  it("refuses a malformed code or extra fields, without using up an attempt", async () => {
    const p = await newParent();
    for (const code of ["123", "12345", "abcd", " 1234", "", 1234, null]) {
      assert.equal((await verify(p.jwt, code)).status, 400, `accepted ${JSON.stringify(code)}`);
    }
    const extra = await api("/auth/verify-email-code", {
      method: "POST",
      token: p.jwt,
      body: { code: p.code, email: "x@test.com" },
    });
    assert.equal(extra.status, 400);

    assert.equal((await stored(p.email)).verificationAttempts, 0);
    assert.equal((await verify(p.jwt, p.code)).status, 200);
  });

  it("never stores or returns the code itself", async () => {
    const p = await newParent();
    const user = await stored(p.email);

    assert.match(user.verificationCodeHash, /^[a-f0-9]{64}$/);
    assert.equal(JSON.stringify(user.toObject()).includes(`"${p.code}"`), false);
    assert.equal(JSON.stringify(user.toJSON()).includes("verificationCode"), false);
  });

  describe("resend", () => {
    it("needs a signed-in parent", async () => {
      const res = await api("/auth/resend-verification", { method: "POST" });
      assert.equal(res.status, 401);
    });

    it("sends a new code and the old one stops working", async () => {
      const p = await newParent();
      const fresh = await newCode(p);

      assert.equal((await verify(p.jwt, p.code)).status, 400);
      assert.equal((await verify(p.jwt, fresh)).status, 200);
    });

    it("sends each code under a subject of its own, without the code", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
      const p = await newParent();
      // As soon as the page allows it: 30 seconds
      for (let i = 0; i < 3; i += 1) {
        t.mock.timers.tick(30_000);
        assert.equal((await resend(p.jwt)).status, 200);
      }
      const mails = outbox.filter((mail) => mail.to === p.email);
      assert.equal(mails.length, 4);
      assert.equal(new Set(mails.map(({ email }) => email.subject)).size, 4);
      for (const { code, email } of mails) {
        assert.match(email.subject, /^Verify your email address - sent at /);
        assert.ok(!email.subject.includes(code));
      }
    });

    it("gives 5 new attempts and 10 new minutes", async () => {
      const p = await newParent();
      for (let i = 0; i < 5; i += 1) await verify(p.jwt, wrong(p.code));
      await User.updateOne(
        { email: p.email },
        { verificationCodeExpiresAt: new Date(Date.now() - 1000) },
      );

      const fresh = await newCode(p);
      const user = await stored(p.email);
      assert.equal(user.verificationAttempts, 0);
      const minutes = (user.verificationCodeExpiresAt - Date.now()) / 60000;
      assert.ok(minutes > 9 && minutes <= 10);

      assert.equal((await verify(p.jwt, fresh)).status, 200);
    });

    it("is refused for an already verified parent", async () => {
      const p = await newParent();
      assert.equal((await verify(p.jwt, p.code)).status, 200);
      assert.equal((await resend(p.jwt)).status, 409);
    });
  });
});
