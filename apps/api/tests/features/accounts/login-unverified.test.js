// No account signs in before its email is verified (docs/contracts/login.md)
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import User from "../../../src/features/accounts/models/User.js";
import { startTestApp, stopTestApp, api, makeStaff, registerParent } from "../../helpers/api.js";

// Loaded after the test helper, because the mailer reads the settings the helper sets.
const { outbox } = await import("../../../src/shared/email/mailer.js");

const PASSWORD = "Password123!";
const login = (email, password = PASSWORD) =>
  api("/auth/login", { method: "POST", body: { email, password } });
const resend = (token) => api("/auth/resend-verification", { method: "POST", token });
const verify = (token, email) =>
  api("/auth/verify-email-code", {
    method: "POST",
    token,
    body: { code: outbox.findLast((mail) => mail.to === email).code },
  });

describe("logging in before the email is verified", () => {
  before(startTestApp);
  after(stopTestApp);

  it("is refused, and works once the emailed code is checked", async () => {
    const parent = await registerParent({ verified: false });
    const refused = await login(parent.email);
    assert.equal(refused.status, 403);
    assert.equal(refused.json.status, "fail");
    assert.equal(refused.json.error, "email_not_verified");
    assert.equal(refused.json.user.id, parent.userId);

    // The parent closed the page after signing up: the refusal's token is enough to go on
    assert.equal((await resend(refused.json.token)).status, 200);
    assert.equal((await verify(refused.json.token, parent.email)).status, 200);

    const signedIn = await login(parent.email);
    assert.equal(signedIn.status, 200);
    assert.equal((await api("/families/me", { token: signedIn.json.token })).status, 200);
    // The same token opens the account now, so the parent does not type the password again
    assert.equal((await api("/families/me", { token: refused.json.token })).status, 200);
  });

  it("gives a token that opens nothing else, like the one from signing up", async () => {
    const parent = await registerParent({ verified: false });
    const { token } = (await login(parent.email)).json;
    const closed = [
      ["GET", "/children"],
      ["GET", "/families/me"],
      ["GET", "/families/me/export"],
      ["GET", "/notifications"],
      ["GET", "/tasks"],
      ["GET", "/content"],
      ["GET", "/stories"],
      ["PATCH", "/auth/password", { currentPassword: PASSWORD, newPassword: "Another123!" }],
    ];
    for (const [method, path, body] of closed) {
      for (const each of [token, parent.token]) {
        const res = await api(path, { method, token: each, body });
        assert.equal(res.status, 403, `${method} ${path}`);
        assert.equal(res.json.error, "email_not_verified", `${method} ${path}`);
      }
    }
  });

  it("does not tell someone with a wrong password that the account exists", async () => {
    const parent = await registerParent({ verified: false });
    const wrong = await login(parent.email, "Wrong-password1!");
    const unknown = await login("nobody@test.com");
    assert.equal(wrong.status, 401);
    assert.deepEqual(wrong.json, unknown.json);
    assert.equal(wrong.json.token, undefined);
  });

  it("is the same for a teacher", async () => {
    const teacher = await makeStaff("teacher");
    const user = await User.findByIdAndUpdate(
      teacher.id,
      { passwordHash: await bcrypt.hash(PASSWORD, 4), emailVerifiedAt: null },
      { returnDocument: "after" },
    );
    const refused = await login(user.email);
    assert.equal(refused.status, 403);
    assert.equal((await api("/teacher/children", { token: teacher.token })).status, 403);

    assert.equal((await resend(refused.json.token)).status, 200);
    assert.equal((await verify(refused.json.token, user.email)).status, 200);
    assert.equal((await login(user.email)).status, 200);
  });
});
