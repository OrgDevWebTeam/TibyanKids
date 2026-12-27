import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { startTestApp, stopTestApp, api, makeStaff, registerParent } from "../../helpers/api.js";
import User from "../../../src/features/accounts/models/User.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import Competency from "../../../src/features/progress/models/Competency.js";

// The content admin's Admin profile (docs/contracts/content-admin-profile.md). Synthetic data only.

const PASSWORD = "Password123!";

describe("the content admin's Admin profile", () => {
  let admin;
  let reviewer;
  let parent;
  let competencyId;

  const me = (user = admin) => api("/content-admin/me", { token: user.token });
  const save = (body, path = "", user = admin) =>
    api(`/content-admin/me${path}`, { method: "PATCH", token: user.token, body });
  const post = (path, body, user = admin) =>
    api(`/content-admin/me${path}`, { method: "POST", token: user.token, body });

  before(async () => {
    await startTestApp();
    admin = await makeStaff("content_admin");
    await User.updateOne(
      { _id: admin.id },
      { $set: { name: "Huda K.", passwordHash: await bcrypt.hash(PASSWORD, 4) } },
    );
    reviewer = await makeStaff("reviewer");
    parent = await registerParent();
    const competency = await Competency.create({
      domain: "character",
      code: "T-PROFILE",
      name: { ar: "كفاءة", en: "Test competency" },
    });
    competencyId = competency._id;
  });
  after(stopTestApp);

  it("shows the account with its switches, on by default but product news", async () => {
    const res = await me();
    assert.equal(res.status, 200);
    const { account } = res.json;
    assert.equal(account.name, "Huda K.");
    assert.equal(account.role, "content_admin");
    assert.ok(account.email.endsWith("@test.com"));
    assert.ok(account.joinedAt);
    assert.equal(account.passwordChangedAt, null);
    assert.deepEqual(account.notifications, {
      reviewDecisions: true,
      contentReports: true,
      productNews: false,
    });
    assert.ok(!("passwordHash" in account));
  });

  it("is only for content admins", async () => {
    assert.equal((await me(parent)).status, 403);
    assert.equal((await me(reviewer)).status, 403);
    assert.equal((await api("/content-admin/me")).status, 401);
  });

  it("saves the name and the language, and only them", async () => {
    const res = await save({ name: "  Huda Kamal ", locale: "en" });
    assert.equal(res.status, 200);
    assert.equal(res.json.account.name, "Huda Kamal");
    assert.equal(res.json.account.locale, "en");

    assert.equal((await save({})).status, 400);
    assert.equal((await save({ name: "" })).status, 400);
    assert.equal((await save({ locale: "fr" })).status, 400);
    // The email and the role have their own ways
    assert.equal((await save({ email: "new@test.com" })).status, 400);
    assert.equal((await save({ role: "platform_admin" })).status, 400);
    assert.equal((await User.findById(admin.id)).role, "content_admin");
  });

  it("saves the switches, with the date product news was agreed", async () => {
    const res = await save({ contentReports: false, productNews: true }, "/notifications");
    assert.equal(res.status, 200);
    assert.deepEqual(res.json.account.notifications, {
      reviewDecisions: true,
      contentReports: false,
      productNews: true,
    });
    assert.ok((await User.findById(admin.id)).preferences.productNewsConsentAt);

    await save({ productNews: false }, "/notifications");
    assert.equal((await User.findById(admin.id)).preferences.productNewsConsentAt, null);
    assert.equal((await save({ dailyReminder: false }, "/notifications")).status, 400);
    assert.equal((await save({ contentReports: "no" }, "/notifications")).status, 400);
    await save({ contentReports: true }, "/notifications");
  });

  describe("the author's notices", () => {
    const create = async () => {
      const res = await api("/content", {
        method: "POST",
        token: admin.token,
        body: {
          title: "Honesty challenge",
          type: "lesson",
          ageBand: "6-8",
          language: "ar",
          domain: "character",
          level: 1,
          estimatedMinutes: 10,
          competencies: [competencyId],
        },
      });
      assert.equal(res.status, 201, JSON.stringify(res.json));
      return res.json.content._id;
    };
    const notices = (contentId) =>
      Notification.find({ userId: admin.id, contentId })
        .lean()
        .then((all) => all.map((n) => n.type));

    it("leaves out review decisions when they are turned off, and keeps the rest", async () => {
      await save({ reviewDecisions: false }, "/notifications");
      const id = await create();
      const act = (action, user, body) =>
        api(`/content/${id}/${action}`, { method: "PATCH", token: user.token, body });
      assert.equal((await act("submit-review", admin)).status, 200);
      assert.equal((await act("reject", reviewer, { notes: ["Too hard"] })).status, 200);
      assert.deepEqual(await notices(id), []);

      await save({ reviewDecisions: true }, "/notifications");
      assert.equal((await act("submit-review", admin)).status, 200);
      assert.equal((await act("reject", reviewer, { notes: ["Again"] })).status, 200);
      assert.deepEqual(await notices(id), ["content_rejected"]);
    });

    it("leaves out reports when they are turned off", async () => {
      const id = await create();
      const publish = await api(`/content/${id}/publish`, {
        method: "PATCH",
        token: admin.token,
      });
      assert.equal(publish.status, 200);
      await save({ contentReports: false }, "/notifications");
      const report = await api(`/content/${id}/reports`, {
        method: "POST",
        token: parent.token,
        body: { reason: "other", details: "Synthetic words" },
      });
      assert.equal(report.status, 201);
      assert.deepEqual(await notices(id), []);
      await save({ contentReports: true }, "/notifications");
    });
  });

  describe("a new email", () => {
    it("asks for the password, then changes only once the code is typed", async () => {
      const wrong = await post("/email", { email: "huda.new@test.com", password: "nope" });
      assert.equal(wrong.status, 403);
      assert.equal(wrong.json.error, "wrong_password");

      const sent = await post("/email", { email: "huda.new@test.com", password: PASSWORD });
      assert.equal(sent.status, 200);
      // Not changed yet
      assert.notEqual((await me()).json.account.email, "huda.new@test.com");

      const { outbox } = await import("../../../src/shared/email/mailer.js");
      const { code } = outbox.findLast((mail) => mail.to === "huda.new@test.com");
      const confirmed = await post("/email/confirm", { code });
      assert.equal(confirmed.status, 200);
      assert.equal((await me()).json.account.email, "huda.new@test.com");
    });

    it("refuses an address another account has", async () => {
      const taken = (await User.findById(reviewer.id)).email;
      const res = await post("/email", { email: taken, password: PASSWORD });
      assert.equal(res.status, 409);
      assert.equal(res.json.error, "email_taken");
    });
  });
});
