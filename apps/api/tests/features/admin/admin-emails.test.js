// The emails a platform admin sends (docs/contracts/admin-emails.md): product news only to the people
// who turned it on, and what a person is told when their account is suspended, closed or deleted.
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { confirmed } from "../../helpers/adminConfirmation.js";
import { api, makeStaff, registerParent, startTestApp, stopTestApp } from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import BillingAccount from "../../../src/features/billing/models/BillingAccount.js";
import Coupon, { CouponUse } from "../../../src/features/billing/models/Coupon.js";
import EmailTally, { EMAIL_KINDS } from "../../../src/shared/models/EmailTally.js";
import Family from "../../../src/features/accounts/models/Family.js";
import ProductNews from "../../../src/features/admin/models/ProductNews.js";
import User from "../../../src/features/accounts/models/User.js";
import { newsEmail } from "../../../src/shared/email/newsEmails.js";
import { sendNews, sendWaitingNews } from "../../../src/features/admin/services/productNews.js";
import { stopToken } from "../../../src/features/admin/services/stopToken.js";
import { countEmail } from "../../../src/shared/email/emailTally.js";
import { mailer, outbox } from "../../../src/shared/email/mailer.js";

const PASSWORD = "Password123!";
const NEWS = {
  subject: "A new planet",
  body: "Hello <b>all</b>\n\nSecond part",
  link: { label: "See it", url: "https://example.com/new" },
};

describe("the admin's emails", () => {
  let admin;
  let parent;

  before(startTestApp);
  after(stopTestApp);
  beforeEach(async () => {
    await User.updateMany({}, { $set: { "preferences.notifications.productNews": false } });
    await Promise.all([ProductNews.deleteMany({}), AuditEvent.collection.deleteMany({})]);
    admin = await makeStaff("platform_admin");
    await User.updateOne(
      { _id: admin.id },
      { $set: { passwordHash: await bcrypt.hash(PASSWORD, 4) } },
    );
    parent = await registerParent();
    outbox.length = 0;
  });

  const newsOn = async (who, productNews = true) => {
    const res = await api("/families/me/notifications", {
      method: "PATCH",
      token: who.token,
      body: { productNews },
    });
    assert.equal(res.status, 200);
  };
  const emailOf = async (id) => (await User.findById(id).lean()).email;
  const send = (body = NEWS, path = "/admin/emails/news", token = admin.token) =>
    confirmed(path, { method: "POST", token, body: { ...body, password: PASSWORD } });
  const change = (id, action, body = {}) =>
    confirmed(`/admin/users/${id}/${action}`, {
      method: "POST",
      token: admin.token,
      body: { ...body, password: PASSWORD },
    });
  /** The answer comes before the emails do. */
  async function until(ready) {
    for (let i = 0; i < 100; i += 1) {
      const found = await ready();
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    return assert.fail("It did not happen in time");
  }
  const mailTo = (to, subject) =>
    until(() => outbox.find((mail) => mail.to === to && mail.email.subject.includes(subject)));

  it("sends product news only to accounts in use that have it on", async () => {
    const [off, suspended, unverified] = [
      await registerParent(),
      await registerParent(),
      await registerParent(),
    ];
    for (const who of [parent, suspended, unverified]) await newsOn(who);
    await User.updateOne({ _id: suspended.userId }, { $set: { status: "suspended" } });
    await User.updateOne({ _id: unverified.userId }, { $set: { emailVerifiedAt: null } });
    outbox.length = 0;

    assert.equal((await api("/admin/emails", { token: admin.token })).json.readers, 1);
    const res = await send();
    assert.equal(res.status, 201, JSON.stringify(res.json));
    const news = await until(() => ProductNews.findOne({ status: "sent" }).lean());
    assert.deepEqual([news.total, news.sent, news.failed], [1, 1, 0]);
    assert.deepEqual(
      outbox.map((mail) => mail.to),
      [await emailOf(parent.userId)],
    );
    assert.ok(!outbox.some((mail) => mail.to === off.email));

    const { subject, html, text, headers } = outbox[0].email;
    assert.equal(subject, "A new planet");
    assert.ok(html.includes("Hello &lt;b&gt;all&lt;/b&gt;") && !html.includes("<b>all"));
    assert.ok(html.includes('href="https://example.com/new"'));
    assert.match(text, /Stop product news: http.+\/en\/stop-news#/);
    // Tests run on localhost: a header that opens nothing would only look like spam
    assert.equal(headers, undefined);
    const stopUrl = (language) => `https://app.example.com/${language}/stop-news#t`;
    assert.deepEqual(newsEmail({ ...NEWS, stopUrl }).headers, {
      "List-Unsubscribe": "<https://app.example.com/en/stop-news#t>",
    });

    const event = await AuditEvent.findOne({ action: "news.sent" }).lean();
    assert.deepEqual([event.meta.field, event.meta.newValue], ["A new planet", "1"]);
    const [shown] = (await api("/admin/emails", { token: admin.token })).json.news;
    assert.deepEqual([shown.status, shown.sent, shown.total], ["sent", 1, 1]);
  });

  it("needs the password, every text and an https address", async () => {
    await newsOn(parent);
    const without = await api("/admin/emails/news", {
      method: "POST",
      token: admin.token,
      body: { ...NEWS, password: PASSWORD },
    });
    assert.equal(without.json.error, "confirmation_expired");
    for (const wrong of [
      { ...NEWS, subject: " " },
      { ...NEWS, subject: "a\nb" },
      { ...NEWS, body: undefined },
      { ...NEWS, link: { ...NEWS.link, url: "javascript:alert(1)" } },
      { ...NEWS, link: { ...NEWS.link, url: "http://example.com" } },
    ])
      assert.equal((await send(wrong)).status, 400, JSON.stringify(wrong));
    for (const token of [parent.token, (await makeStaff("content_admin")).token])
      assert.equal((await api("/admin/emails", { token })).status, 403);
    assert.equal(await ProductNews.countDocuments(), 0);
    // The longest text still fits, also in letters of 2 bytes and more
    assert.equal((await send({ ...NEWS, body: "é".repeat(3000) })).status, 201);
  });

  it("sends a test only to the admin", async () => {
    await newsOn(parent);
    outbox.length = 0;
    const res = await api("/admin/emails/news/test", {
      method: "POST",
      token: admin.token,
      body: NEWS,
    });
    assert.equal(res.status, 200);
    assert.deepEqual(
      outbox.map((mail) => mail.to),
      [await emailOf(admin.id)],
    );
    assert.equal(await ProductNews.countDocuments(), 0);
  });

  it("goes on where it stopped, and never sends to a reader twice", async (t) => {
    const others = [await registerParent(), await registerParent(), await registerParent()];
    for (const who of [parent, ...others]) await newsOn(who);
    const got = [];
    let problem = null;
    t.mock.method(mailer, "sendNewsEmail", async ({ to }) => {
      if (got.length === 1 && problem) throw problem;
      got.push(to);
    });
    t.mock.method(console, "error", () => {});
    const news = await ProductNews.create({ ...NEWS, total: 4, createdBy: admin.id });
    // Resend is down after the first one
    problem = Object.assign(new Error("Resend could not be reached"), { tryLater: true });
    await sendNews(news._id);
    let now = await ProductNews.findById(news._id).lean();
    assert.deepEqual([now.status, now.sent, now.failed], ["sending", 1, 0]);
    // One turned it off meanwhile, and two servers go on at once
    await newsOn(others[2], false);
    problem = null;
    await Promise.all([sendWaitingNews(), sendWaitingNews()]);
    now = await ProductNews.findById(news._id).lean();
    assert.deepEqual([now.status, now.sent], ["sent", 3]);
    assert.equal(new Set(got).size, 3);
    assert.equal(got.length, 3);
  });

  it("counts an address that is refused, and gives up after three days of trouble", async (t) => {
    await newsOn(parent);
    t.mock.method(console, "error", () => {});
    let tryLater = false;
    t.mock.method(mailer, "sendNewsEmail", async () => {
      throw Object.assign(new Error("refused"), { tryLater });
    });
    const news = await ProductNews.create({ ...NEWS, total: 1, createdBy: admin.id });
    await sendNews(news._id);
    const first = await ProductNews.findById(news._id).lean();
    assert.deepEqual([first.status, first.sent, first.failed], ["sent", 0, 1]);
    tryLater = true;
    const old = await ProductNews.create({
      ...NEWS,
      total: 1,
      createdBy: admin.id,
      createdAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
    });
    await sendNews(old._id);
    assert.equal((await ProductNews.findById(old._id).lean()).status, "stopped");
  });

  it("does not count an email as sent when it was only kept", async (t) => {
    await newsOn(parent);
    t.mock.method(mailer, "sendNewsEmail", async () => false);
    const news = await ProductNews.create({ ...NEWS, total: 1, createdBy: admin.id });
    await sendNews(news._id);
    const { status, sent, failed } = await ProductNews.findById(news._id).lean();
    assert.deepEqual([status, sent, failed], ["sent", 0, 1]);
    const test = { method: "POST", token: admin.token, body: NEWS };
    assert.equal((await api("/admin/emails/news/test", test)).json.error, "test_address");
    t.mock.method(mailer, "sendAccountStatusEmail", async () => false);
    await change(parent.userId, "suspend", { reason: "security" });
    const again = await api(`/admin/users/${parent.userId}/status-email`, {
      method: "POST",
      token: admin.token,
    });
    assert.equal(again.json.error, "email_failed");
  });

  it("counts every automatic email by its kind, without who got it", async () => {
    const totals = async () => (await api("/admin/emails", { token: admin.token })).json.automatic;
    // The emails of the accounts made above can still be on their way to the count
    await until(async () => (await totals()).kinds[0].sent > 0);
    await EmailTally.deleteMany({});
    const none = await totals();
    assert.equal(none.since, null);
    assert.deepEqual(
      none.kinds.map(({ kind }) => kind),
      [...EMAIL_KINDS],
    );
    assert.ok(none.kinds.every(({ sent, failed }) => sent === 0 && failed === 0));

    await mailer.sendPasswordResetEmail({ to: "a@example.com", code: "123456" });
    await mailer.sendPasswordResetEmail({ to: "b@example.com", code: "123456" });
    await countEmail("receipt", false);
    const of = (all, name) => all.kinds.find(({ kind }) => kind === name);
    const now = await until(async () => {
      const all = await totals();
      return of(all, "password_reset").sent === 2 && all;
    });
    assert.ok(now.since && of(now, "password_reset").lastSentAt);
    assert.deepEqual([of(now, "receipt").sent, of(now, "receipt").failed], [0, 1]);
    assert.equal(of(now, "receipt").lastSentAt, null);
    assert.doesNotMatch(JSON.stringify(await EmailTally.find().lean()), /@/);

    // Older than what the page counts
    await EmailTally.create({ day: new Date(Date.now() - 40 * 86400000), kind: "refund", sent: 9 });
    assert.equal(of(await totals(), "refund").sent, 0);
  });

  it("the link in the email turns product news off, only for its own reader", async () => {
    const other = await registerParent();
    for (const who of [parent, other]) await newsOn(who);
    const stop = (token) => api("/product-news/stop", { method: "POST", body: { token } });
    const token = stopToken(parent.userId);
    const forged = `${other.userId}.${token.split(".")[1]}`;
    for (const wrong of [forged, "x", `${token}x`, other.userId])
      assert.equal((await stop(wrong)).json.error, "bad_link");
    assert.equal((await stop(token)).status, 200);
    assert.equal((await stop(token)).status, 200, "twice is fine");
    const saved = async ({ userId }) => (await User.findById(userId).lean()).preferences;
    assert.equal((await saved(parent)).notifications.productNews, false);
    assert.equal((await saved(parent)).productNewsConsentAt, null);
    assert.equal((await saved(other)).notifications.productNews, true);
  });

  it("tells a person when their account is suspended, closed and opened, with the reason", async () => {
    const to = await emailOf(parent.userId);
    assert.equal((await change(parent.userId, "suspend", { reason: "shared_login" })).status, 200);
    const suspended = await mailTo(to, "Your account has been suspended");
    assert.match(suspended.email.text, /Reason: The account appears to have been shared/);
    assert.match(suspended.email.text, /No subscription payments will be taken/);
    assert.equal((await change(parent.userId, "deactivate", { reason: "other" })).status, 200);
    const closed = await mailTo(to, "Your account has been closed");
    assert.doesNotMatch(closed.email.text, /Reason/);
    assert.equal((await change(parent.userId, "reactivate")).status, 200);
    assert.match(
      (await mailTo(to, "Your account has been reactivated")).email.text,
      /Log in: http.+\/en\/sign-in/,
    );
  });

  it("never writes to an address that was not verified", async () => {
    const stranger = await registerParent({ verified: false });
    outbox.length = 0;
    assert.equal((await change(stranger.userId, "suspend", { reason: "other" })).status, 200);
    const again = await api(`/admin/users/${stranger.userId}/status-email`, {
      method: "POST",
      token: admin.token,
    });
    assert.deepEqual([again.status, again.json.error], [409, "not_verified"]);
    assert.equal(outbox.length, 0);
  });

  it("sends the email about a closed account again, up to three times an hour", async () => {
    const teacher = await makeStaff("teacher");
    const again = (token = admin.token) =>
      api(`/admin/users/${teacher.id}/status-email`, { method: "POST", token });
    assert.equal((await again()).json.error, "account_open");
    assert.equal((await change(teacher.id, "suspend", { reason: "security" })).status, 200);
    const to = await emailOf(teacher.id);
    await mailTo(to, "Your account has been suspended");
    outbox.length = 0;
    for (let i = 0; i < 3; i += 1) assert.equal((await again()).status, 200);
    assert.equal((await again()).status, 429);
    assert.equal(outbox.length, 3);
    assert.match(outbox[0].email.text, /Reason: To protect the security of the account/);
    // It has no family
    assert.doesNotMatch(outbox[0].email.text, /payment/);
    assert.equal(await AuditEvent.countDocuments({ action: "user.status_emailed" }), 3);
    assert.equal((await again(parent.token)).status, 403);
  });

  it("confirms by email that an account was deleted", async () => {
    const to = await emailOf(parent.userId);
    const res = await api("/families/me", {
      method: "DELETE",
      token: parent.token,
      body: { password: PASSWORD },
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.match(
      (await mailTo(to, "Your account has been deleted")).email.text,
      /cannot be undone/,
    );
  });

  describe("to chosen people", () => {
    const people = (...who) => ({ type: "people", ids: who.map(({ userId }) => String(userId)) });
    const familyOf = ({ userId }) => Family.findOne({ parentId: userId }).lean();
    const count = (body) =>
      api("/admin/emails/news/count", { method: "POST", token: admin.token, body });
    const finished = () => until(() => ProductNews.findOne({ status: "sent" }).lean());
    const sentTo = () => outbox.map((mail) => mail.to).sort();
    const coupon = (more = {}) =>
      Coupon.create({ code: "WELCOME20", percent: 20, startsAt: new Date(0), ...more });
    const onPlan = async (who, key) =>
      BillingAccount.collection.updateOne(
        { familyId: (await familyOf(who))._id },
        {
          $set: {
            subscription: { status: "active", plan: { key }, periodEnd: new Date("2099-01-01") },
          },
        },
        { upsert: true },
      );

    beforeEach(() => Promise.all([Coupon.deleteMany({}), CouponUse.deleteMany({})]));

    it("news goes only to the chosen ones who have it on, and who they were is not kept", async () => {
      const [other, off] = [await registerParent(), await registerParent()];
      for (const who of [parent, other]) await newsOn(who);
      outbox.length = 0;
      const audience = people(parent, off);
      assert.equal((await count({ kind: "news", audience })).json.total, 1);
      assert.equal((await send({ ...NEWS, audience })).status, 201);
      const news = await finished();
      assert.deepEqual([news.total, news.sent, news.to], [1, 1, []]);
      assert.deepEqual(sentTo(), [await emailOf(parent.userId)]);
      // Only people with it off: it can be sent, and reaches nobody
      outbox.length = 0;
      await ProductNews.deleteMany({});
      assert.equal((await send({ ...NEWS, audience: people(off) })).status, 201);
      const none = await finished();
      assert.deepEqual([none.total, none.sent, outbox.length], [0, 0, 0]);
    });

    it("a message reaches chosen people without product news, and never carries an offer", async () => {
      await registerParent();
      outbox.length = 0;
      const body = { ...NEWS, kind: "message", audience: people(parent) };
      assert.equal((await send(body)).status, 201);
      await finished();
      assert.deepEqual(sentTo(), [await emailOf(parent.userId)]);
      const { text, html, headers } = outbox[0].email;
      assert.match(text, /Hello,[^]+Kind regards,/);
      assert.doesNotMatch(text + html, /stop-news/);
      assert.equal(headers, undefined);
      const event = await AuditEvent.findOne({ action: "news.sent" }).lean();
      assert.equal(event.meta.newValue, "1, message, people");

      await coupon();
      for (const wrong of [
        { ...body, coupon: "WELCOME20" },
        { ...NEWS, coupon: "WELCOME20" },
        { ...NEWS, kind: "offer" },
        { ...body, audience: { type: "all" } },
        { ...body, audience: { type: "plans", plans: ["free"] } },
        { ...body, audience: { type: "people", ids: [] } },
      ])
        assert.equal((await send(wrong)).status, 400);
    });

    it("reaches the parents on a plan", async () => {
      const paying = await registerParent();
      for (const who of [parent, paying]) await newsOn(who);
      await onPlan(paying, "family");
      outbox.length = 0;
      const on = (...plans) => ({ ...NEWS, audience: { type: "plans", plans } });
      assert.equal((await send(on("family"))).status, 201);
      await finished();
      assert.deepEqual(sentTo(), [await emailOf(paying.userId)]);
      const both = { audience: { type: "plans", plans: ["free", "family"] } };
      assert.equal((await count(both)).json.total, 2);
    });

    it("an offer goes to everyone chosen who can use the coupon, also with product news off", async () => {
      const [paying, used] = [await registerParent(), await registerParent()];
      await onPlan(paying, "family");
      const made = await coupon({
        holders: ["free"],
        plans: ["family"],
        endsAt: new Date("2099-01-01T00:00:00Z"),
        maxFamilies: 5,
      });
      await CouponUse.create({
        couponId: made._id,
        familyId: (await familyOf(used))._id,
        done: true,
      });
      outbox.length = 0;
      const body = { ...NEWS, kind: "offer", link: null, coupon: "WELCOME20" };
      const chosen = { ...body, audience: people(parent, paying, used) };
      assert.equal((await send(chosen)).status, 201);
      await finished();
      assert.deepEqual(sentTo(), [await emailOf(parent.userId)]);
      const { text, html, subject } = outbox[0].email;
      for (const part of [
        "WELCOME20",
        "20% off one payment",
        "Family",
        "December 31, 2098",
        "is limited",
      ])
        assert.ok(text.includes(part) && html.includes(part), part);
      assert.match(text, /View plans: http.+\/en\/dashboard\/subscription/);
      assert.doesNotMatch(subject, /WELCOME20/);
      assert.match(html, /because you have a Tibyan Kids account/);
      // The link stops offers and leaves product news as it was
      const [, token] = /Stop offers: \S+\/stop-news#(offers\.\S+)/.exec(text);
      await newsOn(parent);
      const stop = (value) => api("/product-news/stop", { method: "POST", body: { token: value } });
      assert.equal((await stop(token.replace("offers.", ""))).json.error, "bad_link");
      assert.equal((await stop(token)).status, 200);
      const { preferences } = await User.findById(parent.userId).lean();
      assert.ok(preferences.offersStoppedAt && preferences.notifications.productNews);
      assert.equal((await send(chosen)).json.error, "no_readers");
      const list = (await api("/admin/emails", { token: admin.token })).json;
      assert.deepEqual(list.coupons, [{ code: "WELCOME20", percent: 20 }]);
      assert.deepEqual([list.news[0].audience, list.news[0].coupon], ["people", "WELCOME20"]);

      await Coupon.updateOne({ _id: made._id }, { $set: { turnedOffAt: new Date() } });
      assert.equal((await send(chosen)).json.error, "coupon_not_live");
      assert.equal(
        (await count({ kind: "offer", coupon: "NOT-ONE" })).json.error,
        "coupon_not_live",
      );
    });

    it("finds people by name or email, with their plan and whether they have news on", async () => {
      await newsOn(parent);
      const email = await emailOf(parent.userId);
      const find = (search, token = admin.token) =>
        api(`/admin/emails/people?search=${encodeURIComponent(search)}`, { token });
      const [found] = (await find(email)).json.people;
      assert.deepEqual(
        [found.id, found.email, found.productNews, found.offers, found.plan.en],
        [String(parent.userId), email, true, true, "Free"],
      );
      assert.equal((await find("a")).status, 400);
      assert.equal((await find(email, parent.token)).status, 403);
      await User.updateOne({ _id: parent.userId }, { $set: { status: "suspended" } });
      assert.deepEqual((await find(email)).json.people, []);
    });
  });
});
