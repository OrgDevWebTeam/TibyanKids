import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import User from "../../../src/features/accounts/models/User.js";
import { USER_NAME_MAX_LENGTH } from "../../../src/shared/constants.js";
import { startTestApp, stopTestApp, api } from "../../helpers/api.js";
import { hashCode } from "../../../src/shared/security/verificationCode.js";
// Loaded after the test helper, because the mailer reads the settings the helper sets.
const { mailer, outbox } = await import("../../../src/shared/email/mailer.js");

const register = (body) => api("/auth/register", { method: "POST", body });
const valid = (n) => ({
  name: `Parent ${n}`,
  email: `reg${n}@test.com`,
  password: "Password123!",
  policyVersion: "v1",
});

describe("registration (FR-AUTH-001)", () => {
  before(startTestApp);
  after(stopTestApp);

  it("stores the accepted policy version, the time and the country", async () => {
    // The code may be sent in lowercase or with spaces: it is saved as a capital two-letter code
    const res = await register({ ...valid(1), country: " jo " });
    assert.equal(res.status, 201);

    const user = await User.findOne({ email: "reg1@test.com" });
    assert.equal(user.termsAcceptedVersion, "v1");
    assert.ok(user.termsAcceptedAt instanceof Date);
    assert.equal(user.country, "JO");
  });

  it("keeps the consent for the children, only when it is given", async () => {
    const agreed = await register({ ...valid(50), childConsent: true });
    assert.equal(agreed.status, 201);
    assert.ok((await User.findOne({ email: "reg50@test.com" })).childConsentAt instanceof Date);

    assert.equal((await register(valid(51))).status, 201);
    const user = await User.findOne({ email: "reg51@test.com" });
    assert.equal(user.childConsentAt, undefined);

    assert.equal((await register({ ...valid(52), childConsent: false })).status, 400);
  });

  it("never makes an admin from a role sent by the client (F8)", async () => {
    const res = await register({ ...valid(41), role: "platform_admin" });
    // Refused (400) or accepted without the field (201): both are safe
    assert.ok([201, 400].includes(res.status), `unexpected status ${res.status}`);

    const user = await User.findOne({ email: "reg41@test.com" });
    if (user) assert.equal(user.role, "parent");
  });

  it("country is optional", async () => {
    const res = await register(valid(2));
    assert.equal(res.status, 201);
  });

  it("refuses registration without accepting a policy", async () => {
    const withoutPolicy = valid(3);
    delete withoutPolicy.policyVersion;
    assert.equal((await register(withoutPolicy)).status, 400);
    assert.equal((await register({ ...valid(4), policyVersion: "" })).status, 400);
  });

  it("accepts a name of exactly the longest length", async () => {
    const res = await register({ ...valid(30), name: "x".repeat(USER_NAME_MAX_LENGTH) });
    assert.equal(res.status, 201);
    assert.equal(
      (await User.findOne({ email: "reg30@test.com" })).name.length,
      USER_NAME_MAX_LENGTH,
    );
  });

  it("refuses a name that is too long with a clear field error, not a database message", async () => {
    const res = await register({ ...valid(31), name: "x".repeat(USER_NAME_MAX_LENGTH + 1) });

    assert.equal(res.status, 400);
    assert.equal(res.json.message, "Invalid input");
    assert.deepEqual(
      res.json.errors.map((e) => e.field),
      ["name"],
    );
    assert.match(res.json.errors[0].message, new RegExp(`${USER_NAME_MAX_LENGTH} characters`));
    assert.equal(await User.countDocuments({ email: "reg31@test.com" }), 0);
  });

  it("the check and the model use the same limit, so a name that passes can be saved", () => {
    assert.equal(User.schema.path("name").options.maxlength, USER_NAME_MAX_LENGTH);
    // The longest name that passes the check is exactly the longest the model accepts
    const user = new User({
      name: "x".repeat(USER_NAME_MAX_LENGTH),
      email: "limit@test.com",
      passwordHash: "x",
    });
    assert.equal(user.validateSync(), undefined);
  });

  it("refuses a country that is free text and not a two-letter code", async () => {
    for (const country of ["Jordan", "J", "JOR", "J0", "", "  ", 12]) {
      const res = await register({ ...valid(40), country });
      assert.equal(res.status, 400, JSON.stringify(country));
      assert.deepEqual(
        res.json.errors.map((e) => e.field),
        ["country"],
      );
    }
    assert.equal(await User.countDocuments({ email: "reg40@test.com" }), 0);
  });

  it("refuses a country that is too long", async () => {
    const res = await register({ ...valid(5), country: "x".repeat(61) });
    assert.equal(res.status, 400);
  });

  it("creates a 4-digit code, stores only its keyed hash, and emails it", async () => {
    outbox.length = 0;
    const res = await register(valid(10));
    assert.equal(res.status, 201);

    assert.equal(outbox.length, 1);
    const mail = outbox[0];
    assert.equal(mail.to, "reg10@test.com");

    assert.match(mail.code, /^\d{4}$/);

    const user = await User.findOne({ email: "reg10@test.com" }).select(
      "+verificationCodeHash +verificationCodeExpiresAt +verificationAttempts",
    );
    assert.equal(user.emailVerifiedAt, null);
    assert.equal(user.verificationCodeHash, hashCode(user._id, mail.code));
    assert.equal(user.verificationAttempts, 0);

    const minutes = (user.verificationCodeExpiresAt - Date.now()) / 60000;
    assert.ok(minutes > 9 && minutes <= 10, `expiry should be about 10 minutes, got ${minutes}`);

    // Neither the code nor its hash leaks through the API response
    const answer = JSON.stringify(res.json);
    assert.ok(!answer.includes(user.verificationCodeHash));
    assert.equal(/"code"/.test(answer), false);
  });

  it("still registers the parent when the verification email cannot be sent", async (t) => {
    t.mock.method(mailer, "sendVerificationEmail", async () => {
      throw new Error("provider down");
    });
    const res = await register(valid(11));
    assert.equal(res.status, 201);
    assert.ok(await User.exists({ email: "reg11@test.com" }));
  });
});
