import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { startTestApp, stopTestApp, api, makeStaff, registerParent } from "../../helpers/api.js";
import User from "../../../src/features/accounts/models/User.js";

// The reviewer's Settings (docs/contracts/content-admin-profile.md). Synthetic data only.

const PASSWORD = "Password123!";

describe("the reviewer's Settings", () => {
  let reviewer;
  let admin;
  let parent;
  const me = (user = reviewer) => api("/reviewer/me", { token: user.token });
  const save = (body) => api("/reviewer/me", { method: "PATCH", token: reviewer.token, body });
  const post = (path, body) =>
    api("/reviewer/me" + path, { method: "POST", token: reviewer.token, body });

  before(async () => {
    await startTestApp();
    reviewer = await makeStaff("reviewer");
    await User.updateOne(
      { _id: reviewer.id },
      { $set: { name: "Sami R.", passwordHash: await bcrypt.hash(PASSWORD, 4) } },
    );
    admin = await makeStaff("content_admin");
    parent = await registerParent();
  });
  after(stopTestApp);

  it("shows the reviewer's own account, without notification switches", async () => {
    const res = await me();
    assert.equal(res.status, 200);
    assert.equal(res.json.account.name, "Sami R.");
    assert.equal(res.json.account.role, "reviewer");
    assert.ok(!("notifications" in res.json.account));
    assert.ok(!("passwordHash" in res.json.account));
  });

  it("is only for reviewers", async () => {
    assert.equal((await me(admin)).status, 403);
    assert.equal((await me(parent)).status, 403);
    assert.equal((await api("/reviewer/me")).status, 401);
    // and the content admin's stays theirs
    assert.equal((await api("/content-admin/me", { token: reviewer.token })).status, 403);
  });

  it("saves the name and the language, and nothing else", async () => {
    const res = await save({ name: " Sami Rami ", locale: "ar" });
    assert.equal(res.status, 200);
    assert.equal(res.json.account.name, "Sami Rami");
    assert.equal(res.json.account.locale, "ar");
    for (const body of [{}, { role: "platform_admin" }, { email: "x@test.com" }])
      assert.equal((await save(body)).status, 400);
    assert.equal((await User.findById(reviewer.id)).role, "reviewer");
  });

  it("changes the email only with the password and the code", async () => {
    const wrong = await post("/email", { email: "sami.new@test.com", password: "nope" });
    assert.equal(wrong.status, 403);
    assert.equal(
      (await post("/email", { email: "sami.new@test.com", password: PASSWORD })).status,
      200,
    );
    assert.notEqual((await me()).json.account.email, "sami.new@test.com");
    const { outbox } = await import("../../../src/shared/email/mailer.js");
    const { code } = outbox.findLast((mail) => mail.to === "sami.new@test.com");
    assert.equal((await post("/email/confirm", { code })).status, 200);
    assert.equal((await me()).json.account.email, "sami.new@test.com");
  });
});
