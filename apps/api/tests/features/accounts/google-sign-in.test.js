// Log in and sign up with Google. The tokens are signed here with a key of our own, in place of
// Google's, so the real checks run and nothing is sent to Google.
import { describe, it, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import jwt from "jsonwebtoken";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Family from "../../../src/features/accounts/models/Family.js";
import User from "../../../src/features/accounts/models/User.js";
import { createResetCode } from "../../../src/shared/security/resetCode.js";
import { createGoogleVerifier } from "../../../src/shared/security/googleToken.js";

const CLIENT_ID = "test.apps.googleusercontent.com";
const google = generateKeyPairSync("rsa", { modulusLength: 2048 });
const stranger = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...google.publicKey.export({ format: "jwk" }), kid: "k1" };

let people = 0;
function person(claims = {}) {
  people += 1;
  return {
    sub: `google-${people}`,
    email: `amina${people}@gmail.com`,
    email_verified: true,
    name: "Amina Khalid",
    ...claims,
  };
}
const tokenOf = (claims, { key = google.privateKey, ...options } = {}) =>
  jwt.sign(claims, key, {
    algorithm: "RS256",
    keyid: "k1",
    audience: CLIENT_ID,
    issuer: "https://accounts.google.com",
    expiresIn: "1h",
    ...options,
  });

describe("Google sign-in", () => {
  let app;
  let keyRequests;
  before(async () => {
    await startTestApp();
    ({ default: app } = await import("../../../src/app.js"));
    await User.init();
  });
  after(stopTestApp);
  beforeEach(() => {
    keyRequests = 0;
    app.locals.verifyGoogleToken = createGoogleVerifier({
      clientId: CLIENT_ID,
      fetchKeys: async () => {
        keyRequests += 1;
        return { keys: [jwk], maxAgeMs: 60_000 };
      },
    });
  });

  const login = (credential) => api("/auth/google", { method: "POST", body: { credential } });
  const signUp = (credential, more = {}) =>
    api("/auth/google/register", {
      method: "POST",
      body: { credential, name: "Amina Khalid", policyVersion: "v1", ...more },
    });

  it("asks a new parent to sign up, then signs them in", async () => {
    const amina = person();
    const unknown = await login(tokenOf(amina));
    assert.equal(unknown.status, 404);
    assert.equal(unknown.json.error, "no_account");
    assert.deepEqual(unknown.json.profile, { name: amina.name, email: amina.email });
    assert.equal(await User.countDocuments({ email: amina.email }), 0);

    const created = await signUp(tokenOf(amina), { country: "jo", childConsent: true });
    assert.equal(created.status, 201);
    assert.equal(created.json.user.role, "parent");
    // No emailed code: the account opens at once
    assert.equal((await api("/children", { token: created.json.token })).status, 200);
    const user = await User.findById(created.json.user.id);
    assert.equal(user.country, "JO");
    assert.equal(user.termsAcceptedVersion, "v1");
    assert.ok(user.emailVerifiedAt);
    const { json } = await api("/families/me", { token: created.json.token });
    assert.equal(json.account.childConsentAt, user.childConsentAt.toISOString());
    assert.equal(await Family.countDocuments({ parentId: user._id }), 1);

    // By the Google account, also after its address changed
    const again = await login(tokenOf({ ...amina, email: "renamed@gmail.com" }));
    assert.equal(again.status, 200);
    assert.equal(again.json.user.id, created.json.user.id);
  });

  it("does not sign up without the policies, or twice", async () => {
    const amina = person();
    assert.equal((await signUp(tokenOf(amina), { policyVersion: undefined })).status, 400);
    const both = await Promise.all([signUp(tokenOf(amina)), signUp(tokenOf(amina))]);
    assert.deepEqual(both.map((res) => res.status).sort(), [201, 409]);
    assert.equal(await User.countDocuments({ email: amina.email }), 1);
  });

  it("joins a verified account with the same email, and its password still works", async () => {
    const parent = await registerParent();
    const token = tokenOf(person({ email: parent.email.toUpperCase(), hd: "test.com" }));
    const res = await login(token);
    assert.equal(res.status, 200);
    assert.equal(res.json.user.id, parent.userId);
    assert.equal((await api("/children", { token: parent.token })).status, 200);
    const body = { email: parent.email, password: "Password123!" };
    assert.equal((await api("/auth/login", { method: "POST", body })).status, 200);
    const audit = { action: "account.google_linked", targetId: parent.userId };
    assert.equal(await AuditEvent.countDocuments(audit), 1);

    // Another Google account with this address does not take it over
    const other = await login(tokenOf(person({ email: parent.email, hd: "test.com" })));
    assert.equal(other.status, 409);
  });

  it("drops the password of an account whose email was never verified", async () => {
    const parent = await registerParent({ verified: false });
    const res = await login(tokenOf(person({ email: parent.email, hd: "test.com" })));
    assert.equal(res.status, 200);
    assert.equal((await api("/children", { token: res.json.token })).status, 200);
    assert.equal((await api("/children", { token: parent.token })).status, 401);
    const body = { email: parent.email, password: "Password123!" };
    assert.equal((await api("/auth/login", { method: "POST", body })).status, 401);
  });

  it("does not join an address that Google does not run", async () => {
    const parent = await registerParent();
    const token = tokenOf(person({ email: parent.email }));
    const res = await login(token);
    assert.equal(res.status, 409);
    assert.equal(res.json.error, "use_password");
    assert.equal((await signUp(token)).status, 409);
  });

  it("refuses staff and suspended accounts, and lets a teacher in", async () => {
    const tokenFor = async (id) =>
      tokenOf(person({ email: (await User.findById(id)).email, hd: "test.com" }));
    assert.equal((await login(await tokenFor((await makeStaff("teacher")).id))).status, 200);
    const suspended = await registerParent();
    await User.updateOne({ _id: suspended.userId }, { status: "suspended" });
    const closed = await registerParent();
    await User.updateOne({ _id: closed.userId }, { status: "deactivated" });
    for (const [id, error] of [
      [suspended.userId, "account_suspended"],
      [closed.userId, "account_deactivated"],
      [(await makeStaff("platform_admin")).id, "google_refused"],
    ]) {
      const res = await login(await tokenFor(id));
      assert.equal(res.status, 403);
      assert.equal(res.json.error, error);
      assert.equal("token" in res.json, false);
    }
    // Google does not run this address, so whoever holds it is told nothing about the account
    const stranger = await login(tokenOf(person({ email: suspended.email })));
    assert.equal(stranger.json.error, "google_refused");
  });

  it("refuses a token that is not Google's, not for us, old or not verified", async () => {
    const amina = person();
    const bad = {
      "another key": tokenOf(amina, { key: stranger.privateKey }),
      "another app": tokenOf(amina, { audience: "other.apps.googleusercontent.com" }),
      "another issuer": tokenOf(amina, { issuer: "https://example.com" }),
      expired: tokenOf(amina, { expiresIn: -120 }),
      "unknown key": tokenOf(amina, { keyid: "k2" }),
      "shared secret": jwt.sign(amina, "secret", { algorithm: "HS256", keyid: "k1" }),
      "email not verified": tokenOf({ ...amina, email_verified: false }),
      "not a token": "hello",
    };
    for (const [why, token] of Object.entries(bad)) {
      assert.equal((await login(token)).status, 401, why);
      assert.equal((await signUp(token)).status, 401, why);
    }
    // Unknown keys do not ask Google again each time
    assert.equal(keyRequests, 1);
  });

  it("says when Google cannot be reached, and when it is not set up", async () => {
    const token = tokenOf(person());
    app.locals.verifyGoogleToken = createGoogleVerifier({
      clientId: CLIENT_ID,
      fetchKeys: async () => {
        throw new Error("down");
      },
    });
    assert.deepEqual(
      [(await login(token)).status, (await login(token)).json.error],
      [503, "google_unavailable"],
    );
    app.locals.verifyGoogleToken = null;
    assert.equal((await login(token)).json.error, "google_off");
  });

  it("deletes the account with the same Google account, confirmed just now", async () => {
    const amina = person();
    const { token, user } = (await signUp(tokenOf(amina))).json;
    const del = (body) => api("/families/me", { method: "DELETE", token, body });
    const account = async (who) => (await api("/families/me", { token: who })).json.account;
    assert.equal((await account(token)).googleLinked, true);

    const old = Math.floor(Date.now() / 1000) - 6 * 60;
    const refused = {
      google_mismatch: tokenOf(person()),
      google_expired: tokenOf({ ...amina, iat: old }),
    };
    for (const [error, credential] of Object.entries(refused)) {
      const res = await del({ credential });
      assert.deepEqual([res.status, res.json.error], [403, error]);
    }
    const forged = await del({ credential: tokenOf(amina, { key: stranger.privateKey }) });
    assert.equal(forged.status, 403);
    assert.equal((await del({})).status, 400);
    assert.equal((await del({ credential: tokenOf(amina), password: "x" })).status, 400);
    assert.equal((await del({ password: "Password123!" })).status, 403);
    assert.ok(await User.exists({ _id: user.id }));

    assert.equal((await del({ credential: tokenOf(amina) })).status, 200);
    assert.equal(await User.exists({ _id: user.id }), null);
    assert.equal(await Family.countDocuments({ parentId: user.id }), 0);
    assert.equal((await login(tokenOf(amina))).status, 404);
  });

  it("changes the email with the same Google account in place of the password", async () => {
    const amina = person();
    const { token, user } = (await signUp(tokenOf(amina))).json;
    const email = "new-" + amina.email;
    const start = (credential) =>
      api("/families/me/email", { method: "POST", token, body: { email, credential } });
    const other = await start(tokenOf(person()));
    assert.deepEqual([other.status, other.json.error], [403, "google_mismatch"]);
    assert.equal((await start(tokenOf(amina))).status, 200);
    const waiting = await User.findById(user.id).select("+emailChangeTo");
    assert.deepEqual([waiting.email, waiting.emailChangeTo], [amina.email, email]);
  });

  it("confirms the parent with the same Google account, confirmed just now", async () => {
    const amina = person();
    const { token, user } = (await signUp(tokenOf(amina))).json;
    const confirm = (body, who = token) =>
      api("/families/me/confirm", { method: "POST", token: who, body });

    const old = Math.floor(Date.now() / 1000) - 6 * 60;
    const refused = {
      google_mismatch: tokenOf(person()),
      google_expired: tokenOf({ ...amina, iat: old }),
    };
    for (const [error, credential] of Object.entries(refused)) {
      const res = await confirm({ credential });
      assert.deepEqual([res.status, res.json.error], [403, error]);
    }
    assert.equal((await confirm({})).status, 400);
    assert.equal((await confirm({ password: "Password123!" })).status, 400);
    assert.equal((await confirm({ credential: tokenOf(amina) }, null)).status, 401);

    const res = await confirm({ credential: tokenOf(amina) });
    assert.deepEqual([res.status, res.json], [200, { status: "success" }]);
    assert.ok(await User.exists({ _id: user.id }));
  });

  it("says when the account has no password, until the parent chooses one", async () => {
    const account = async (token) => (await api("/families/me", { token })).json.account;
    const amina = person();
    const { token } = (await signUp(tokenOf(amina))).json;
    assert.equal((await account(token)).passwordUnset, true);

    const parent = await registerParent();
    assert.equal("passwordUnset" in (await account(parent.token)), false);

    // "Forgot password?" sets one
    const user = await User.findOne({ email: amina.email });
    const { code, hash } = createResetCode(user._id);
    await User.updateOne(
      { _id: user._id },
      {
        passwordResetHash: hash,
        passwordResetExpiresAt: new Date(Date.now() + 60_000),
        passwordResetAttempts: 0,
      },
    );
    const reset = await api("/auth/reset-password", {
      method: "POST",
      body: { email: amina.email, code, newPassword: "Another-pass-1" },
    });
    assert.equal(reset.status, 200);
    const again = (await login(tokenOf(amina))).json.token;
    const now = await account(again);
    assert.deepEqual([now.googleLinked, "passwordUnset" in now], [true, false]);
  });

  it("does not delete an account that is not joined to Google", async () => {
    const parent = await registerParent();
    const body = { credential: tokenOf(person({ email: parent.email })) };
    const res = await api("/families/me", { method: "DELETE", token: parent.token, body });
    assert.deepEqual([res.status, res.json.error], [403, "google_mismatch"]);
    assert.ok(await User.exists({ _id: parent.userId }));
  });

  it("never shows the Google id", async () => {
    const amina = person();
    const { json } = await signUp(tokenOf(amina));
    const user = await User.findById(json.user.id).select("+googleId");
    assert.equal(user.googleId, amina.sub);
    assert.equal("googleId" in user.toJSON(), false);
  });
});
