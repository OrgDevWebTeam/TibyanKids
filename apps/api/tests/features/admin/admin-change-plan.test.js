// A platform admin changes and cancels parents' plans, and what the plans cost
// (docs/contracts/admin-subscriptions.md, docs/contracts/admin-plans.md)
import { after, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { api, makeStaff, registerParent, startTestApp, stopTestApp } from "../../helpers/api.js";
import { confirmed } from "../../helpers/adminConfirmation.js";

await startTestApp();
after(stopTestApp);
const { default: app } = await import("../../../src/app.js");
const { default: AuditEvent } = await import("../../../src/shared/models/AuditEvent.js");
const { default: BillingAccount } =
  await import("../../../src/features/billing/models/BillingAccount.js");
const { default: Family } = await import("../../../src/features/accounts/models/Family.js");
const { default: Notification } =
  await import("../../../src/features/accounts/models/Notification.js");
const { default: Payment } = await import("../../../src/features/billing/models/Payment.js");
const { default: PlanSettings } =
  await import("../../../src/features/billing/models/PlanSettings.js");
const { default: User } = await import("../../../src/features/accounts/models/User.js");
const { planFrom } = await import("../../../src/features/billing/services/plans.js");
const { KINDS, completeValues, onEachPlanet } =
  await import("../../../src/features/billing/services/planLines.js");
const { received } = await import("../../../src/features/billing/services/revenue.js");
const { quoteFor } = await import("../../../src/features/billing/services/quote.js");
const { holdCoupon, withCoupon } =
  await import("../../../src/features/billing/services/coupons.js");
const { default: Coupon, CouponUse } =
  await import("../../../src/features/billing/models/Coupon.js");
const { runBilling } = await import("../../../src/features/billing/services/billingJob.js");
const { outbox } = await import("../../../src/shared/email/mailer.js");
await Promise.all([BillingAccount, Payment, Coupon, CouponUse].map((Model) => Model.init()));

const PASSWORD = randomUUID();
const admin = await makeStaff("platform_admin");
await User.updateOne({ _id: admin.id }, { passwordHash: await bcrypt.hash(PASSWORD, 4) });
const DAY = 86400000;
const ROOT = "/families/me/subscription";
const FAMILY = { key: "family", cycle: "monthly" };
const STARTER = { key: "starter", cycle: "monthly" };

let paypal;
beforeEach(async () => {
  await Promise.all([
    BillingAccount.deleteMany({}),
    Payment.deleteMany({}),
    PlanSettings.deleteMany({}),
    Coupon.deleteMany({}),
    CouponUse.deleteMany({}),
  ]);
  let saved = 0;
  paypal = {
    charges: [],
    startSetup: async () => ({ id: "SETUP", approveUrl: "https://paypal.test/approve" }),
    finishSetup: async () => ({
      vaultId: `V${++saved}-${randomUUID()}`,
      label: "pa•••@example.com",
    }),
    charge: async (payment) => {
      paypal.charges.push(payment);
      return { status: "paid", orderId: "O", captureId: `C-${payment.paymentId}` };
    },
    removeMethod: async () => {},
  };
  app.locals.paypalClient = paypal;
});

const call = (parent, path = "", method = "GET", body) =>
  api(ROOT + path, { method, token: parent.token, body });
const view = async (parent) => (await call(parent)).json.subscription;
const quote = async (parent, plan) => call(parent, "/quote", "POST", { plan });
async function buy(parent, plan) {
  const { json } = await quote(parent, plan);
  return call(parent, "/change", "POST", {
    plan,
    requestId: randomUUID(),
    expectedTodayCents: json.quote.todayCents,
  });
}
async function addAccount(parent) {
  await call(parent, "/methods", "POST", { language: "en" });
  assert.equal((await call(parent, "/methods/finish", "POST")).status, 200);
}
async function paying(plan = STARTER) {
  const parent = await registerParent();
  await addAccount(parent);
  assert.equal((await buy(parent, plan)).json.payment.status, "paid");
  paypal.charges.length = 0;
  return parent;
}
const pathOf = (parent, end = "") => `/admin/subscriptions/${parent.userId}${end}`;
const seen = async (parent) => (await api(pathOf(parent), { token: admin.token })).json.seen;
const post = (path, body) =>
  confirmed(path, {
    method: "POST",
    token: admin.token,
    body: { ...body, password: PASSWORD },
  });
const give = async (parent, plan, months = 0) =>
  post(pathOf(parent, "/plan"), { plan, months, seen: await seen(parent) });
const cancel = async (parent, when) =>
  post(pathOf(parent, "/cancel"), { when, seen: await seen(parent) });
const rowOf = async (parent) =>
  (
    await api("/admin/subscriptions/search", {
      method: "POST",
      token: admin.token,
      body: { search: parent.userId },
    })
  ).json.items[0];
const told = (parent, type) => Notification.countDocuments({ userId: parent.userId, type });
const at = (date, days = 0) => new Date(new Date(date).getTime() + days * DAY + 1000);
const plans = async () => (await api("/admin/plans", { token: admin.token })).json;
const named = (values, key) => values.plans.find((plan) => plan.key === key);
const text = (en, ar = en) => ({ en, ar });
async function savePlans(change) {
  const { version, values } = await plans();
  change(values);
  return post("/admin/plans", { version, values });
}

describe("changing a parent's plan", () => {
  it("gives a plan to a parent who never paid, and it ends without a payment", async () => {
    const parent = await registerParent();
    assert.equal((await give(parent, FAMILY)).status, 409, "a plan needs a time");
    const done = await give(parent, FAMILY, 3);
    assert.equal(done.status, 200, JSON.stringify(done.json));
    const now = await view(parent);
    assert.deepEqual([now.status, now.plan.key, now.nextPaymentAt], ["granted", "family", null]);
    const row = await rowOf(parent);
    assert.deepEqual([row.type, row.state, row.pays.amount], ["family", "granted", 0]);
    assert.equal(await told(parent, "plan_changed"), 1);
    // Also with an account that could pay: nobody agreed to it
    await addAccount(parent);
    await runBilling(paypal, at(now.periodEnd));
    assert.equal(await view(parent), null);
    assert.equal(paypal.charges.length, 0);
  });

  it("charges a parent who pays nothing now, and the new price at the next payment", async () => {
    const parent = await paying();
    const before = await view(parent);
    const body = { plan: FAMILY, months: 0, seen: await seen(parent) };
    const preview = await api(pathOf(parent, "/preview"), {
      method: "POST",
      token: admin.token,
      body,
    });
    assert.deepEqual(
      [preview.json.nextPaymentAt, preview.json.nextPaymentCents],
      [before.periodEnd, 1900],
    );
    assert.equal((await view(parent)).plan.key, "starter", "a preview changes nothing");
    assert.equal((await give(parent, FAMILY)).status, 200);
    const now = await view(parent);
    assert.deepEqual(
      [now.status, now.plan.key, now.periodEnd],
      ["active", "family", before.periodEnd],
    );
    assert.equal(paypal.charges.length, 0);
    assert.ok(outbox.some(({ email }) => email.text.includes("$19.00")));
    await runBilling(paypal, at(now.periodEnd));
    assert.deepEqual(
      paypal.charges.map((charge) => charge.amountCents),
      [1900],
    );
  });

  it("leaves a week to read about a higher price, and adds free months after the paid time", async () => {
    const parent = await paying();
    const soon = at(Date.now(), 2);
    await BillingAccount.updateMany({}, { $set: { "subscription.periodEnd": soon } });
    await give(parent, FAMILY);
    const pushed = new Date((await view(parent)).periodEnd);
    assert.ok(pushed - Date.now() > 6.9 * DAY && pushed - Date.now() < 7.1 * DAY);
    await give(parent, STARTER, 2);
    const later = await view(parent);
    assert.equal(later.status, "active");
    assert.ok(new Date(later.periodEnd) - pushed > 57 * DAY);
  });

  it("never gives back more than was paid when the parent changes the plan after", async () => {
    const parent = await paying();
    await give(parent, { key: "family_plus", cycle: "monthly" });
    const { json } = await quote(parent, { key: "family_plus", cycle: "yearly" });
    assert.equal(json.quote.kind, "switch");
    assert.ok(json.quote.creditCents <= 900, String(json.quote.creditCents));
  });

  it("keeps a cancelled plan cancelled, and starts an overdue one again", async () => {
    const parent = await paying();
    await call(parent, "/cancel", "POST", {});
    await give(parent, FAMILY);
    assert.equal((await view(parent)).status, "cancelled");
    await BillingAccount.updateMany(
      {},
      {
        $set: {
          "subscription.status": "past_due",
          "subscription.cancelledAt": null,
          "subscription.periodEnd": at(Date.now(), -2),
        },
      },
    );
    assert.equal((await give(parent, FAMILY, 1)).status, 200);
    assert.equal((await view(parent)).status, "granted");
  });

  it("lets the parent go on with a given plan, or buy another at its full price", async () => {
    const parent = await registerParent();
    await give(parent, FAMILY, 1);
    assert.equal((await call(parent, "/resume", "POST")).json.error, "no_method");
    const { json } = await quote(parent, { key: "family_plus", cycle: "monthly" });
    assert.deepEqual([json.quote.kind, json.quote.todayCents], ["start", 2900]);
    await addAccount(parent);
    const { subscription } = (await call(parent, "/resume", "POST")).json;
    assert.deepEqual([subscription.status, subscription.nextPaymentCents], ["active", 1900]);
    await runBilling(paypal, at(subscription.periodEnd));
    assert.equal(paypal.charges.length, 1);
  });

  it("refuses an old view, a waiting payment, wrong input and everyone else", async () => {
    const parent = await paying();
    const old = await seen(parent);
    await give(parent, FAMILY);
    const again = await post(pathOf(parent, "/plan"), { plan: STARTER, months: 0, seen: old });
    assert.equal(again.json.error, "stale");
    const { _id } = await Family.findOne({ parentId: parent.userId });
    await Payment.updateMany({ familyId: _id }, { $set: { status: "pending" } });
    assert.equal((await give(parent, STARTER)).json.error, "payment_pending");
    assert.equal((await give(parent, { key: "gold", cycle: "monthly" })).status, 400);
    assert.equal((await give(parent, STARTER, 25)).status, 400);
    assert.equal(
      (await api(`/admin/subscriptions/${admin.id}`, { token: admin.token })).status,
      404,
    );
    const unconfirmed = { plan: STARTER, months: 0, seen: await seen(parent), password: "x" };
    for (const [token, status] of [
      [admin.token, 409],
      [parent.token, 403],
      [(await makeStaff("reviewer")).token, 403],
    ]) {
      const res = await api(pathOf(parent, "/plan"), { method: "POST", token, body: unconfirmed });
      assert.equal(res.status, status);
    }
    assert.equal((await view(parent)).plan.key, "family");
  });

  it("writes down who changed what", async () => {
    const parent = await paying();
    const { json } = await give(parent, FAMILY, 2);
    const event = await AuditEvent.findById(json.auditId).lean();
    assert.equal(event.action, "subscription.plan_changed");
    assert.equal(String(event.targetId), parent.userId);
    assert.deepEqual(event.meta, {
      oldValue: "starter, monthly, active",
      newValue: "family, monthly, active, +2 months",
      method: "password",
    });
    const log = await api("/admin/audit-events?action=subscription.plan_changed", {
      token: admin.token,
    });
    assert.equal(log.json.items[0].meta.oldValue, "starter, monthly, active");
  });
});

describe("cancelling a parent's plan", () => {
  it("at the end of the paid time: it stays open, and nothing more is paid", async () => {
    const parent = await paying();
    assert.equal((await cancel(parent, "period_end")).status, 200);
    const now = await view(parent);
    assert.equal(now.status, "cancelled");
    assert.equal((await cancel(parent, "period_end")).json.error, "already_cancelled");
    assert.equal(await told(parent, "plan_cancelled"), 1);
    await runBilling(paypal, at(now.periodEnd));
    assert.equal(await view(parent), null);
    assert.equal(paypal.charges.length, 0);
  });

  it("at once, also after it was cancelled for later; then there is nothing to cancel", async () => {
    const parent = await paying();
    await cancel(parent, "period_end");
    assert.equal((await cancel(parent, "now")).status, 200);
    assert.equal(await view(parent), null);
    assert.equal((await rowOf(parent)).type, "free");
    assert.equal(await told(parent, "subscription_ended"), 1);
    assert.equal((await cancel(parent, "now")).json.error, "no_plan");
  });
});

describe("changing what the plans cost", () => {
  const LINE = { label: text("Books", "كتب"), count: 1, rule: null };
  it("is what new families pay and see, with one audit event for each value", async () => {
    const res = await savePlans((values) => {
      named(values, "starter").monthlyCents = 1200;
      named(values, "starter").limits.children = 2;
      values.discounts.yearly = 50;
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.version, 1);
    assert.equal(await AuditEvent.countDocuments({ action: "plans.updated" }), 3);
    const parent = await registerParent();
    const starter = (await call(parent, "/plans")).json.plans[0];
    assert.deepEqual(
      [starter.monthlyCents, starter.yearlyCents, starter.children],
      [1200, 7200, 2],
    );
    assert.equal((await quote(parent, STARTER)).json.quote.todayCents, 1200);
  });

  it("does not sell a hidden plan, and a family that has it keeps it", async () => {
    const parent = await paying();
    await savePlans((values) => void (named(values, "starter").hidden = true));
    const other = await registerParent();
    assert.equal((await quote(other, STARTER)).json.error, "plan_hidden");
    const keys = (await call(other, "/plans")).json.plans.map((plan) => plan.key);
    assert.deepEqual(keys, ["family", "family_plus"]);
    await runBilling(paypal, at((await view(parent)).periodEnd));
    assert.equal((await view(parent)).plan.key, "starter");
    // An admin can still give it
    assert.equal((await give(other, STARTER, 1)).status, 200);
  });

  it("prices each thing in the custom plan, with one audit event for each", async () => {
    const custom = {
      key: "custom",
      cycle: "monthly",
      children: 1,
      planets: { quran: 10 },
      oneToOne: 0,
      groupSessions: 2,
      teacherReview: false,
      levelUp: false,
    };
    const parent = await paying(custom);
    const before = await AuditEvent.countDocuments({ action: "plans.updated" });
    const res = await savePlans(({ custom: rates }) => {
      rates.planets.quran = { planetCents: 500, minutesCents: 10 };
      Object.assign(rates, { childCents: 0, groupCents: 100, maxGroup: 1 });
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(await AuditEvent.countDocuments({ action: "plans.updated" }), before + 5);
    // 500 + 2 * 10 + 2 * 100, also for the family that has more than can be picked now
    assert.equal((await quote(await registerParent(), custom)).status, 400);
    await runBilling(paypal, at((await view(parent)).periodEnd));
    assert.equal(paypal.charges.at(-1).amountCents, 720);
  });

  it("raises the price of the families that have the plan after telling them", async () => {
    const parent = await paying();
    await savePlans((values) => void (named(values, "starter").monthlyCents = 1500));
    const { periodEnd, nextPaymentCents } = await view(parent);
    assert.equal(nextPaymentCents, 900, "not told yet");
    await runBilling(paypal, at(periodEnd, -10));
    await runBilling(paypal, at(periodEnd, -9));
    assert.equal(await told(parent, "plan_price_changing"), 1);
    assert.equal((await view(parent)).nextPaymentCents, 1500);
    await runBilling(paypal, at(periodEnd));
    assert.equal(paypal.charges.at(-1).amountCents, 1500);
  });

  it("keeps the old price once when it is too late to tell, and lowers it at once", async () => {
    const parent = await paying();
    const { periodEnd } = await view(parent);
    await savePlans((values) => void (named(values, "starter").monthlyCents = 1500));
    await runBilling(paypal, at(periodEnd, -3));
    await runBilling(paypal, at(periodEnd));
    assert.equal(paypal.charges.at(-1).amountCents, 900);
    await savePlans((values) => void (named(values, "starter").monthlyCents = 500));
    await runBilling(paypal, at((await view(parent)).periodEnd));
    assert.equal(paypal.charges.at(-1).amountCents, 500);
  });

  it("refuses values that make no sense, an old version and nothing at all", async () => {
    const { values } = await plans();
    assert.equal((await savePlans(() => {})).status, 400);
    for (const spoil of [
      (v) => void (named(v, "starter").monthlyCents = 0),
      (v) => void (named(v, "starter").monthlyCents = 9.5),
      (v) => void (v.discounts.yearly = 100),
      (v) => void v.plans.push({ ...named(v, "starter"), key: null }),
      (v) =>
        void v.plans.push({ ...named(v, "starter"), key: "plan_00000000", name: text("Gold") }),
      (v) => void (named(v, "starter").name.ar = " "),
      (v) => void named(v, "starter").items.push(LINE, LINE),
      (v) => void (named(v, "starter").items = [{ ...LINE, count: -1 }]),
      (v) => void (named(v, "starter").limits.children = 0),
      (v) => void (named(v, "starter").limits.minutes.quran = 0),
      (v) => void delete named(v, "starter").limits.minutes.story,
      (v) => void (named(v, "starter").limits.minutes = 30),
      (v) => void (named(v, "starter").discount = 91),
      (v) => void delete v.custom.planets.story,
      (v) => void (v.custom.planets.quran.minutesCents = -1),
      (v) => void (v.custom.groupCents = 1.5),
      (v) => void (v.custom.maxMinutes = 601),
      (v) => [...v.plans, v.custom].forEach((plan) => (plan.hidden = true)),
    ])
      assert.equal((await savePlans(spoil)).status, 400, String(spoil));
    await savePlans((v) => void (named(v, "starter").limits.oneToOne = 3));
    named(values, "starter").limits.oneToOne = 5;
    assert.equal((await post("/admin/plans", { version: 0, values })).json.error, "stale");
    assert.equal(
      (await api("/admin/plans", { token: (await registerParent()).token })).status,
      403,
    );
  });
});

describe("adding, renaming and deleting plans", () => {
  const GOLD = {
    key: null,
    name: text("Gold", "الذهبية"),
    tagline: text("", ""),
    monthlyCents: 4000,
    discount: 0,
    hidden: false,
    items: [
      { label: text("Printed books", "كتب مطبوعة"), count: 3, rule: null },
      { label: text("Priority support", "دعم سريع"), count: null, rule: null },
    ],
    limits: {
      children: 3,
      oneToOne: null,
      groupSessions: null,
      minutes: onEachPlanet(null),
      levelUp: true,
      teacherReview: true,
      placementTest: true,
    },
  };
  const addGold = async () => {
    const res = await savePlans((values) => void values.plans.push(structuredClone(GOLD)));
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json.values.plans.at(-1).key;
  };

  it("sells a new plan with its own lines, and names it everywhere", async () => {
    const key = await addGold();
    assert.match(key, /^plan_[0-9a-f]{8}$/);
    const parent = await paying({ key, cycle: "yearly" });
    const { plan } = await view(parent);
    assert.deepEqual([plan.name, plan.priceCents], [GOLD.name, 36000]);
    assert.deepEqual(plan.items, [
      // Its limit is a line by itself
      { label: text("Children", "الأطفال"), count: 3, kind: "children" },
      ...["one_to_one", "group_sessions", "minutes"].map((kind) => ({
        label: { ...KINDS[`unlimited_${kind}`] },
        count: null,
        kind: `unlimited_${kind}`,
      })),
      // What is on in it is said too
      ...["level_up", "review", "placement"].map((kind) => ({
        label: { ...KINDS[kind] },
        count: null,
        kind,
      })),
      ...GOLD.items.map(({ label, count }) => ({ label, count, kind: null })),
    ]);
    assert.ok(outbox.at(-1).email.text.includes("Gold"));
    const { json: list } = await api("/admin/subscriptions/search", {
      method: "POST",
      token: admin.token,
      body: { type: key },
    });
    assert.deepEqual([list.total, list.totals.types[key], list.names[key]], [1, 1, GOLD.name]);
    const account = await api(`/admin/users/${parent.userId}?scope=customers`, {
      token: admin.token,
    });
    assert.deepEqual(account.json.user.plan.name, GOLD.name);
    const activity = await api("/admin/audit-events/payments", { token: admin.token });
    assert.deepEqual(activity.json.items[0].plan.name, GOLD.name);
    const { json } = await give(parent, STARTER);
    const event = await AuditEvent.findById(json.auditId).lean();
    assert.equal(event.meta.oldValue, "Gold, yearly, active");
  });

  it("renames a plan and its lines at once, and keeps old receipts", async () => {
    const parent = await paying();
    const res = await savePlans((values) => {
      const starter = named(values, "starter");
      starter.name = text("Seed", "بذرة");
      Object.assign(starter.limits, {
        children: 2,
        groupSessions: 4,
        minutes: onEachPlanet(90),
        levelUp: false,
      });
      starter.items = [
        { label: text("Lessons", "دروس"), count: null, rule: "oneToOne" },
        { label: text("Story books", "كتب قصص"), count: 1, rule: null },
      ];
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const offer = (await call(parent, "/plans")).json.plans[0];
    assert.deepEqual(
      offer.items.map(({ label, count, kind }) => [label.en, count, kind]),
      [
        ["Children", 2, "children"],
        ["Lessons", 2, null],
        ["Group sessions a month for each child", 4, "group_sessions"],
        ["Minutes a day on each planet", 90, "minutes"],
        ["Teacher review", null, "review"],
        ["Placement test", null, "placement"],
        ["Story books", 1, null],
      ],
    );
    assert.deepEqual([offer.children, offer.sessions], [2, 2]);
    const now = await view(parent);
    assert.equal(now.plan.name.en, "Seed");
    assert.equal(now.plan.items.length, 7);
    const receipt = (await call(parent, "/payments")).json.payments[0];
    assert.equal(receipt.plan.name.en, "Starter");
    await runBilling(paypal, at(now.periodEnd));
    assert.equal((await view(parent)).plan.items.length, 7);
  });

  it("gives each planet its own minutes: a line for each on the card, and an event for each change", async () => {
    const minutes = { quran: 45, arabic: 20, faith: 20, character: null, story: 10 };
    const parent = await paying();
    const res = await savePlans(
      (values) => void (named(values, "starter").limits.minutes = minutes),
    );
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.deepEqual(named(res.json.values, "starter").limits.minutes, minutes);
    const time = ({ items }) =>
      items
        .filter(({ kind }) => /minutes/.test(kind))
        .map(({ label, count, kind }) => [label.en, count, kind]);
    const lines = [
      ["Minutes a day on Quran", 45, "minutes_quran"],
      ["Minutes a day on Arabic", 20, "minutes_arabic"],
      ["Minutes a day on Faith", 20, "minutes_faith"],
      ["Unlimited time on Manners", null, "unlimited_minutes_character"],
      ["Minutes a day on Story", 10, "minutes_story"],
    ];
    assert.deepEqual(time((await call(parent, "/plans")).json.plans[0]), lines);
    assert.deepEqual(time((await view(parent)).plan), lines);

    const change = (values) => void (named(values, "starter").limits.minutes.quran = 50);
    const { json } = await savePlans(change);
    const event = await AuditEvent.findOne({ action: "plans.updated" }).sort({ _id: -1 }).lean();
    assert.equal(json.status, "success");
    assert.match(JSON.stringify(event.meta), /limits\.minutes\.quran/);
    assert.deepEqual([event.meta.oldValue, event.meta.newValue], ["45", "50"]);
  });

  it("deletes a plan: families that have it keep and renew it, and nobody else gets it", async () => {
    const key = await addGold();
    const gold = { key, cycle: "monthly" };
    const parent = await paying(gold);
    const res = await savePlans((values) => {
      values.plans = values.plans.filter((plan) => plan.key !== key);
    });
    assert.equal(res.status, 200);
    assert.ok(!("deleted" in res.json.values));
    const other = await registerParent();
    assert.equal((await quote(other, gold)).json.error, "plan_hidden");
    assert.equal((await give(other, gold, 1)).json.error, "plan_hidden");
    await runBilling(paypal, at((await view(parent)).periodEnd));
    assert.equal(paypal.charges.at(-1).amountCents, 4000);
    const now = await view(parent);
    assert.deepEqual([now.plan.name, now.plan.items.length], [GOLD.name, 9]);
    assert.equal((await rowOf(parent)).type, key);
    // An unpaid one can still be paid
    await BillingAccount.updateMany(
      { subscription: { $ne: null } },
      { $set: { "subscription.status": "past_due" } },
    );
    assert.equal((await quote(parent, gold)).json.quote.todayCents, 4000);
    // The key does not come back
    const again = await savePlans((values) => void values.plans.push({ ...GOLD, key }));
    assert.equal(again.status, 400);
  });

  it("shows the free plan as an admin wrote it, without a price, or not at all", async () => {
    const parent = await registerParent();
    const first = (await call(parent, "/plans")).json.free;
    assert.equal(first.name.en, "Free");
    const res = await savePlans(({ free }) => {
      free.name = text("Explorer", "المستكشف");
      free.items = [{ label: text("Children", "الأطفال"), count: 1, rule: null }];
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const { free } = (await call(parent, "/plans")).json;
    assert.deepEqual([free.name.en, free.items[0].kind], ["Explorer", "unlimited_minutes"]);
    const account = await api(`/admin/users/${parent.userId}?scope=customers`, {
      token: admin.token,
    });
    assert.equal(account.json.user.plan.name.en, "Explorer");
    const events = await AuditEvent.find({ "meta.field": /^free\./ }).lean();
    assert.deepEqual(events.map(({ meta }) => meta.field).sort(), ["free.includes", "free.name"]);

    for (const wrong of [
      ({ free }) => void (free.monthlyCents = 500),
      ({ free }) => void (free.name = text("starter")),
      (values) => void delete values.free,
    ])
      assert.equal((await savePlans(wrong)).status, 400);
    // Nobody can buy it
    assert.equal((await quote(parent, { key: "free", cycle: "monthly" })).status, 400);
    await savePlans(({ free }) => void (free.hidden = true));
    assert.equal((await call(parent, "/plans")).json.free, null);
  });

  it("gives settings saved before there was a free plan its first words", async () => {
    await savePlans((values) => void (named(values, "starter").monthlyCents = 1000));
    await PlanSettings.updateOne({}, { $unset: { "values.free": 1 } });
    assert.equal((await plans()).values.free.name.en, "Free");
    const parent = await registerParent();
    assert.equal((await call(parent, "/plans")).json.free.name.en, "Free");
  });
});

describe("the discount of a plan, and coupons", () => {
  const offer = (change) =>
    savePlans((values) => void Object.assign(named(values, "family"), change));
  const quoted = async (parent, plan, coupon) =>
    (await call(parent, "/quote", "POST", { plan, coupon })).json;
  const buyWith = async (parent, plan, coupon) =>
    call(parent, "/change", "POST", {
      plan,
      coupon,
      requestId: randomUUID(),
      expectedTodayCents: (await quoted(parent, plan, coupon)).quote?.todayCents ?? 0,
    });
  const newcomer = async () => {
    const parent = await registerParent();
    await addAccount(parent);
    return parent;
  };

  it("takes the discount off every payment, and the card can show the full price", async () => {
    const parent = await paying(FAMILY);
    assert.equal((await offer({ discount: 20 })).status, 200);
    const { plans: sold } = (await call(parent, "/plans")).json;
    const family = sold.find(({ key }) => key === "family");
    assert.deepEqual(
      [family.monthlyCents, family.fullMonthlyCents, family.discount],
      [1520, 1900, 20],
    );
    assert.deepEqual([family.yearlyCents, family.fullYearlyCents], [13680, 17100]);
    // A family that has the plan too, from its next payment
    await runBilling(paypal, at((await view(parent)).periodEnd));
    assert.equal(paypal.charges.at(-1).amountCents, 1520);
  });

  const COUPON = {
    code: "WELCOME",
    percent: 50,
    plans: ["family"],
    holders: [],
    startsOn: null,
    duration: null,
    maxFamilies: null,
  };
  const make = (change) => post("/admin/coupons", { ...COUPON, ...change });
  const list = async () => (await api("/admin/coupons", { token: admin.token })).json.coupons;
  const only = async () => (await list())[0];
  const act = async (action) => post(`/admin/coupons/${(await only()).id}/${action}`, {});

  it("takes a coupon off the first payment only, once for each family", async () => {
    const made = await make({ code: " welcome " });
    assert.equal(made.status, 201, JSON.stringify(made.json));
    const parent = await newcomer();
    assert.ok(!JSON.stringify((await call(parent, "/plans")).json).includes("WELCOME"));
    assert.equal((await quoted(parent, FAMILY)).quote.takesCoupon, true);
    assert.equal((await quoted(parent, STARTER)).quote.takesCoupon, true);
    const { quote: found } = await quoted(parent, FAMILY, " welcome ");
    assert.deepEqual(found.coupon, { code: "WELCOME", percent: 50, offCents: 950 });
    assert.deepEqual([found.todayCents, found.nextPaymentCents], [950, 1900]);
    assert.equal((await only()).used, 0, "looking at a price uses nothing");

    const { payment } = (await buyWith(parent, FAMILY, "WELCOME")).json;
    assert.deepEqual([payment.amountCents, payment.coupon.offCents], [950, 950]);
    assert.equal(paypal.charges.at(-1).amountCents, 950);
    assert.equal((await only()).used, 1);
    // A change gives back no more than what was paid
    const yearly = await quoted(parent, { key: "family", cycle: "yearly" });
    assert.ok(yearly.quote.creditCents <= 950);
    await runBilling(paypal, at((await view(parent)).periodEnd));
    assert.equal(paypal.charges.at(-1).amountCents, 1900);

    await cancel(parent, "now");
    assert.equal((await quoted(parent, FAMILY, "WELCOME")).error, "coupon_used");
  });

  it("gives the first time for free with 100%, and takes the whole price after it", async () => {
    await make({ percent: 100, plans: [] });
    const parent = await newcomer();
    const { json } = await buyWith(parent, STARTER, "WELCOME");
    // A receipt like any other: the whole price, the coupon, and nothing paid
    assert.equal(json.subscription?.status, "active");
    assert.deepEqual([json.payment.status, json.payment.amountCents], ["paid", 0]);
    assert.deepEqual(json.payment.coupon, { code: "WELCOME", percent: 100, offCents: 900 });
    assert.match(json.payment.receiptNumber, /^TK-/);
    assert.equal(json.payment.paidWith, null);
    const { payments } = (await call(parent, "/payments")).json;
    assert.deepEqual(
      payments.map(({ receiptNumber }) => receiptNumber),
      [json.payment.receiptNumber],
    );
    assert.equal(json.payment.seller, null);
    // It brought no money in
    const inRevenue = { ...received(), mode: { $exists: true } };
    assert.equal(await Payment.countDocuments(inRevenue), 0);
    assert.equal(await Payment.countDocuments({ ...inRevenue, amountCents: 0 }), 1);
    const { email } = outbox.findLast(({ email }) =>
      email?.text.includes(json.payment.receiptNumber),
    );
    assert.match(email.text, /Price before the coupon: \$9\.00\nCoupon WELCOME: 100% off/);
    assert.match(email.text, /Total paid: \$0\.00/);
    assert.match(email.text, /Next payment: \$9\.00/);
    // The coupon is said once, with what it took off
    assert.equal(email.text.split("WELCOME").length, 2);
    assert.match(email.text, /taken from your saved payment method/);
    assert.equal(json.subscription.nextPaymentCents, 900);
    assert.equal(paypal.charges.length, 0);
    assert.equal((await only()).used, 1);
    // Nothing was paid, so an upgrade pays for its days and gives nothing back
    const yearly = await quoted(parent, { key: "starter", cycle: "yearly" });
    assert.equal(yearly.quote.creditCents, 0);
    await runBilling(paypal, at((await view(parent)).periodEnd));
    assert.equal(paypal.charges.at(-1).amountCents, 900);
    // It still needs a way to pay later
    const other = await registerParent();
    assert.equal((await buyWith(other, STARTER, "WELCOME")).json.error, "no_method");
  });

  it("stops after so many families, also at the same moment, and gives a failed place back", async () => {
    await make({ maxFamilies: 1 });
    const [first, second] = [await newcomer(), await newcomer()];
    // The bank says no: the place is free again
    const { charge } = paypal;
    paypal.charge = async () => ({ status: "failed", orderId: "O", reason: "DECLINED" });
    assert.equal((await buyWith(first, FAMILY, "WELCOME")).json.payment.status, "failed");
    assert.deepEqual([(await only()).used, (await only()).state], [0, "live"]);
    paypal.charge = charge;

    const body = { plan: FAMILY, coupon: "WELCOME", expectedTodayCents: 950 };
    const answers = await Promise.all(
      [first, second].map((parent) =>
        call(parent, "/change", "POST", { ...body, requestId: randomUUID() }),
      ),
    );
    assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 409]);
    assert.equal(answers.find(({ status }) => status === 409).json.error, "coupon_used_up");
    assert.equal(paypal.charges.length, 1);
    assert.deepEqual([(await only()).used, (await only()).state], [1, "used_up"]);
    assert.equal((await quoted(await newcomer(), FAMILY, "WELCOME")).error, "coupon_used_up");
  });

  it("keeps the place of a payment that PayPal has not decided", async () => {
    await make({ maxFamilies: 1 });
    const parent = await newcomer();
    paypal.charge = async () => ({ status: "pending", orderId: "O" });
    paypal.readOrder = async () => ({ status: "paid", orderId: "O", captureId: randomUUID() });
    assert.equal((await buyWith(parent, FAMILY, "WELCOME")).json.payment.status, "pending");
    assert.equal((await only()).state, "used_up");
    assert.equal((await call(parent, "/check-payment", "POST")).json.payment.status, "paid");
    assert.equal((await only()).used, 1);
    const { _id: familyId } = await Family.findOne({ parentId: parent.userId });
    assert.equal((await CouponUse.findOne({ familyId })).done, true);
  });

  it("writes down a coupon that was used, by whom and for what, but not one that was only typed", async () => {
    await make();
    const parent = await newcomer();
    await quoted(parent, FAMILY, "WELCOME");
    const used = () => AuditEvent.find({ action: "coupon.used", actorId: parent.userId }).lean();
    assert.equal((await used()).length, 0);
    assert.equal((await buyWith(parent, FAMILY, "WELCOME")).status, 200);
    const [event, ...more] = await used();
    assert.equal(more.length, 0);
    assert.equal(event.actorRole, "parent");
    assert.equal(String(event.targetId), String((await Coupon.findOne()).id));
    assert.deepEqual(event.meta, {
      field: "WELCOME",
      newValue: "50% off, -9.50 USD, family, monthly",
    });
    const log = await api("/admin/audit-events?action=coupon.used", { token: admin.token });
    assert.equal(log.json.items[0].targetName, "WELCOME");
    assert.deepEqual(log.json.items[0].meta, event.meta);
  });

  it("writes down the plan before and after when the parent changes, cancels or resumes", async () => {
    const parent = await paying(FAMILY);
    assert.equal((await buyWith(parent, STARTER)).status, 200);
    assert.equal((await call(parent, "/cancel", "POST", { details: "my secret" })).status, 200);
    assert.equal((await call(parent, "/resume", "POST")).status, 200);
    const events = await AuditEvent.find({
      actorId: parent.userId,
      action: /^billing\.(plan_changed|cancelled|resumed)$/,
    })
      .sort({ _id: -1 })
      .limit(3)
      .lean();
    const day = /\d{4}-\d{2}-\d{2}/;
    assert.deepEqual(
      events
        .reverse()
        .map(({ action, meta }) => [action, meta.oldValue, meta.newValue.replace(day, "DAY")]),
      [
        ["billing.plan_changed", "family, monthly, active", "starter, monthly, from DAY"],
        ["billing.cancelled", "family, monthly, active", "ends DAY"],
        ["billing.resumed", "family, monthly, cancelled", "family, monthly, active"],
      ],
    );
    assert.doesNotMatch(JSON.stringify(events), /my secret/);
  });

  it("says what a coupon is now: scheduled, live, expired, used up or off", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const day = (days) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
    const until = async (duration, startsOn = null) => {
      await Coupon.deleteMany({});
      const res = await make({ duration, startsOn });
      assert.equal(res.status, 201, JSON.stringify(res.json));
      return only();
    };
    const days = ({ startsAt, endsAt }) =>
      Math.round((new Date(endsAt) - new Date(startsAt)) / DAY);
    assert.equal(days(await until({ count: 3, unit: "day" })), 3);
    assert.equal(days(await until({ count: 2, unit: "week" })), 14);
    assert.ok([28, 29, 30, 31].includes(days(await until({ count: 1, unit: "month" }))));
    assert.ok([365, 366].includes(days(await until({ count: 1, unit: "year" }))));
    assert.deepEqual([(await until(null)).endsAt, (await only()).state], [null, "live"]);
    assert.equal((await until({ count: 1, unit: "week" }, day(3))).state, "scheduled");
    const parent = await newcomer();
    assert.equal((await quoted(parent, FAMILY, "WELCOME")).error, "coupon_invalid");
    assert.ok(today && (await make({ code: "PAST", startsOn: day(-3) })).status === 400);

    await until({ count: 1, unit: "day" });
    assert.equal((await quoted(parent, FAMILY, "WELCOME")).quote.todayCents, 950);
    await Coupon.collection.updateOne({}, { $set: { endsAt: new Date(Date.now() - 1000) } });
    assert.equal((await only()).state, "expired");
    // Ended between the page and the payment
    const late = await call(parent, "/change", "POST", {
      plan: FAMILY,
      coupon: "WELCOME",
      requestId: randomUUID(),
      expectedTodayCents: 950,
    });
    assert.equal(late.json.error, "coupon_invalid");
    assert.equal(paypal.charges.length, 0);
  });

  it("turns a coupon off and on, deletes only an unused one, and writes it all down", async () => {
    await make();
    const parent = await newcomer();
    assert.equal((await act("turn-off")).status, 200);
    assert.equal((await act("turn-off")).status, 409);
    assert.equal((await only()).state, "off");
    assert.equal((await quoted(parent, FAMILY, "WELCOME")).error, "coupon_invalid");
    assert.equal((await act("turn-on")).status, 200);
    await buyWith(parent, FAMILY, "WELCOME");
    assert.equal((await act("delete")).json.error, "coupon_in_use");
    assert.equal((await make()).json.error, "code_taken");
    await Coupon.deleteMany({});
    await make();
    assert.equal((await act("delete")).status, 200);
    assert.deepEqual(await list(), []);
    const actions = await AuditEvent.distinct("action", { "meta.field": "WELCOME" });
    assert.deepEqual(actions.sort(), [
      "coupon.created",
      "coupon.deleted",
      "coupon.turned_off",
      "coupon.turned_on",
      "coupon.used",
    ]);
  });

  it("refuses a coupon that makes no sense, a wrong password and other roles", async () => {
    for (const wrong of [
      { code: "A B" },
      { code: "AB" },
      { percent: 0 },
      { percent: 101 },
      { plans: ["plan_00000000"] },
      { plans: ["family", "family"] },
      { plans: ["free"] },
      { holders: ["plan_00000000"] },
      { holders: ["free", "free"] },
      { duration: { count: 0, unit: "day" } },
      { duration: { count: 1, unit: "hour" } },
      { maxFamilies: 0 },
      { startsOn: "soon" },
    ])
      assert.equal((await make(wrong)).status, 400, JSON.stringify(wrong));
    const refused = await confirmed("/admin/coupons", {
      method: "POST",
      token: admin.token,
      body: { ...COUPON, password: "wrong" },
    });
    assert.equal(refused.status, 403);
    assert.deepEqual(await list(), []);
    const parent = await newcomer();
    assert.equal((await api("/admin/coupons", { token: parent.token })).status, 403);
    await make();
    assert.equal((await quoted(parent, FAMILY, "NOTHING")).error, "coupon_invalid");
    assert.equal((await quoted(parent, STARTER, "WELCOME")).error, "coupon_other_plan");
    // Moving to a smaller plan costs nothing today, so there is nothing to lower
    assert.equal((await quoted(await paying(FAMILY), STARTER, "WELCOME")).error, "coupon_invalid");
  });

  const PLUS = { key: "family_plus", cycle: "monthly" };
  const kept = (parent, coupon) => call(parent, "/coupon", "POST", { coupon });

  it("is only for the families it says: Family can go up to Family+ with it, Free cannot", async () => {
    assert.equal((await make({ plans: ["family_plus"], holders: ["family"] })).status, 201);
    const [shown] = await list();
    assert.deepEqual(
      [shown.holders, shown.plans].map(([{ name }]) => name.en),
      ["Family", "Family+"],
    );
    const { json } = await api("/admin/coupons", { token: admin.token });
    assert.equal(json.holders[0].key, "free");

    const free = await newcomer();
    assert.equal((await quoted(free, PLUS)).quote.takesCoupon, true);
    assert.equal((await quoted(free, PLUS, "WELCOME")).error, "coupon_not_yours");
    const refused = await call(free, "/change", "POST", {
      plan: PLUS,
      coupon: "WELCOME",
      requestId: randomUUID(),
      expectedTodayCents: 1450,
    });
    assert.equal(refused.json.error, "coupon_not_yours");
    assert.equal((await quoted(await paying(STARTER), PLUS, "WELCOME")).error, "coupon_not_yours");

    const parent = await paying(FAMILY);
    const { quote: whole } = await quoted(parent, PLUS);
    assert.deepEqual([whole.kind, whole.takesCoupon], ["upgrade", true]);
    const { quote: half } = await quoted(parent, PLUS, "WELCOME");
    assert.equal(half.todayCents, whole.todayCents - Math.round(whole.todayCents / 2));
    assert.equal(half.nextPaymentCents, 2900);
    paypal.charges.length = 0;
    const bought = (await buyWith(parent, PLUS, "WELCOME")).json;
    assert.equal(bought.subscription.plan.key, "family_plus");
    assert.equal(paypal.charges[0].amountCents, half.todayCents);
    assert.equal((await only()).used, 1);
    // What is given back later is no more than what was paid for this time
    const { quote: later } = await quoted(parent, { key: "family_plus", cycle: "yearly" });
    assert.ok(later.creditCents <= 1900 + half.todayCents);
    paypal.charges.length = 0;
    await runBilling(paypal, at((await view(parent)).periodEnd));
    // The other families of this test renew too
    assert.ok(paypal.charges.some(({ amountCents }) => amountCents === 2900));
  });

  it("is for families without a plan, whatever they buy, when it says Free", async () => {
    await make({ plans: [], holders: ["free"] });
    assert.equal((await quoted(await newcomer(), PLUS, "WELCOME")).quote.todayCents, 1450);
    assert.equal((await quoted(await paying(FAMILY), PLUS, "WELCOME")).error, "coupon_not_yours");
  });

  it("goes up for free with 100%, and to a longer time with the unused days", async () => {
    await make({ plans: [], percent: 100 });
    const up = await paying(FAMILY);
    paypal.charges.length = 0;
    const { json } = await buyWith(up, PLUS, "WELCOME");
    assert.deepEqual([json.payment.amountCents, json.subscription.plan.key], [0, "family_plus"]);
    assert.equal(paypal.charges.length, 0);
    assert.equal((await only()).used, 1);

    await make({ code: "YEAR", plans: [] });
    const longer = await paying(FAMILY);
    const yearly = { key: "family", cycle: "yearly" };
    const { quote: whole } = await quoted(longer, yearly);
    const { quote: half } = await quoted(longer, yearly, "YEAR");
    assert.deepEqual([half.kind, half.creditCents], ["switch", whole.creditCents]);
    assert.equal(half.todayCents, whole.todayCents - Math.round(whole.todayCents / 2));
  });

  it("comes off the next payment of the plan a family has already, once", async () => {
    await make({ plans: ["family_plus"], holders: ["family_plus"], maxFamilies: 1 });
    const other = await paying(FAMILY);
    assert.equal((await call(other, "")).json.takesCoupon, true);
    assert.equal((await kept(other, "WELCOME")).json.error, "coupon_not_yours");
    assert.equal((await kept(await newcomer(), "WELCOME")).json.error, "no_plan");

    const parent = await paying(PLUS);
    assert.equal((await call(parent, "")).json.takesCoupon, true);
    const { json } = await kept(parent, " welcome ");
    assert.deepEqual(json.subscription.coupon, { code: "WELCOME", percent: 50 });
    assert.deepEqual([json.subscription.nextPaymentCents, json.takesCoupon], [1450, false]);
    assert.equal((await only()).state, "used_up");
    assert.equal((await kept(parent, "WELCOME")).status, 409);
    // Not now after all: it can be typed again
    assert.equal((await call(parent, "/coupon", "DELETE")).json.subscription.coupon, null);
    assert.equal((await only()).used, 0);
    await kept(parent, "WELCOME");

    paypal.charges.length = 0;
    await runBilling(paypal, at((await view(parent)).periodEnd));
    // The other families of this test renew too
    assert.ok(paypal.charges.some(({ amountCents }) => amountCents === 1450));
    const next = await view(parent);
    assert.deepEqual([next.coupon, next.nextPaymentCents], [null, 2900]);
    assert.equal((await kept(parent, "WELCOME")).json.error, "coupon_used");
    assert.equal((await only()).used, 1);
  });

  it("gives a kept coupon back when the plan changes or ends before the payment", async () => {
    const uses = async () => (await only()).used;
    const PER = { plans: ["family"], holders: ["family"] };
    const ways = [
      (parent) => buyWith(parent, PLUS),
      (parent) => buyWith(parent, STARTER),
      (parent) => cancel(parent, "now"),
      (parent) => give(parent, PLUS, 1),
    ];
    for (const change of ways) {
      await Coupon.deleteMany({});
      await CouponUse.deleteMany({});
      await make(PER);
      const parent = await paying(FAMILY);
      assert.equal((await kept(parent, "WELCOME")).status, 200);
      assert.equal(await uses(), 1);
      const res = await change(parent);
      assert.equal(res.status, 200, JSON.stringify(res.json));
      assert.equal(await uses(), 0);
      assert.ok(!(await view(parent))?.coupon);
    }
  });

  it("gives a receipt for a next payment that a coupon covers", async () => {
    await make({ percent: 100, plans: [] });
    const parent = await paying(FAMILY);
    await kept(parent, "WELCOME");
    paypal.charges.length = 0;
    await runBilling(paypal, at((await view(parent)).periodEnd));
    assert.equal(paypal.charges.length, 0);
    const [last] = (await call(parent, "/payments")).json.payments;
    assert.deepEqual([last.kind, last.amountCents, last.coupon.offCents], ["renewal", 0, 1900]);
    assert.match(last.receiptNumber, /^TK-/);
    const now = await view(parent);
    assert.deepEqual([now.status, now.coupon, now.nextPaymentCents], ["active", null, 1900]);
  });

  it("works for a family whose last plan ended", async () => {
    await make({ plans: ["family"], holders: ["free"] });
    const former = await paying(STARTER);
    await cancel(former, "now");
    assert.equal((await quoted(former, FAMILY, "WELCOME")).quote.todayCents, 950);
  });

  it("waits with a cancelled plan until the parent resumes, or is given back", async () => {
    await make({ plans: ["family"], holders: ["family"] });
    const parent = await paying(FAMILY);
    await call(parent, "/cancel", "POST", {});
    assert.equal((await call(parent)).json.takesCoupon, true);
    const { subscription } = (await kept(parent, "WELCOME")).json;
    // Typing a coupon never starts the payments again
    assert.deepEqual([subscription.status, subscription.nextPaymentCents], ["cancelled", null]);
    assert.equal(subscription.coupon.code, "WELCOME");
    const resumed = await call(parent, "/resume", "POST");
    assert.equal(resumed.json.subscription.nextPaymentCents, 950);

    await call(parent, "/cancel", "POST", {});
    assert.equal((await only()).used, 1);
    paypal.charges.length = 0;
    await runBilling(paypal, at((await view(parent)).periodEnd));
    assert.equal(paypal.charges.length, 0);
    assert.equal((await only()).used, 0);
  });

  it("goes with a smaller plan to its first payment", async () => {
    await make({ plans: ["starter"], holders: ["family"] });
    const parent = await paying(FAMILY);
    assert.equal((await kept(parent, "WELCOME")).json.error, "coupon_other_plan");
    await buyWith(parent, STARTER);
    assert.equal((await kept(parent, "WELCOME")).json.subscription.nextPaymentCents, 450);
    paypal.charges.length = 0;
    await runBilling(paypal, at((await view(parent)).periodEnd));
    assert.equal(paypal.charges[0].amountCents, 450);
  });

  it("takes a trial's coupon off the payment after it, also all of it", async () => {
    await make();
    await make({ code: "FREE", percent: 100 });
    for (const [code, first] of [
      ["WELCOME", 950],
      ["FREE", 0],
    ]) {
      const parent = await newcomer();
      const now = new Date();
      const { _id: familyId } = await Family.findOne({ parentId: parent.userId });
      const trial = quoteFor(null, planFrom(FAMILY), { now, trialDays: 7 });
      const { change, todayCents, nextPaymentCents } = await withCoupon(trial, code, {
        familyId,
        now,
      });
      assert.deepEqual([todayCents, nextPaymentCents], [0, first]);
      await holdCoupon(code, familyId);
      await BillingAccount.updateOne({ familyId }, { $set: { subscription: change } });
      assert.equal((await view(parent)).nextPaymentCents, first);
      paypal.charges.length = 0;
      await runBilling(paypal, at((await view(parent)).periodEnd));
      assert.deepEqual(
        paypal.charges.map(({ amountCents }) => amountCents),
        first ? [first] : [],
      );
      const paid = await view(parent);
      assert.deepEqual([paid.status, paid.nextPaymentCents], ["active", 1900]);
      paypal.charges.length = 0;
      await runBilling(paypal, at(paid.periodEnd));
      assert.equal(paypal.charges.at(-1).amountCents, 1900);
      await BillingAccount.deleteMany({});
    }
  });

  it("shows a change at once to parents and on the landing page, the same for both", async () => {
    const parent = await registerParent();
    const res = await savePlans((values) => {
      const starter = named(values, "starter");
      Object.assign(starter, {
        name: text("Launch", "الانطلاق"),
        monthlyCents: 1000,
        discount: 20,
      });
      starter.items.push({ label: text("Printed book", "كتاب مطبوع"), count: 1, rule: null });
      named(values, "family_plus").hidden = true;
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const [inside, landing] = [(await call(parent, "/plans")).json, (await api("/plans")).json];
    for (const part of ["currency", "free", "plans", "cycles"])
      assert.deepEqual(landing[part], inside[part], part);
    assert.deepEqual(
      landing.plans.map(({ key }) => key),
      ["starter", "family"],
    );
    const [starter] = landing.plans;
    assert.equal(starter.name.en, "Launch");
    assert.deepEqual(
      [starter.monthlyCents, starter.fullMonthlyCents, starter.discount],
      [800, 1000, 20],
    );
    assert.ok(starter.items.some(({ label, count }) => label.en === "Printed book" && count === 1));
  });

  it("reads what was saved before: tracks, and minutes for each planet", () => {
    const { plans: before } = completeValues();
    const old = (minutes) => ({ ...before[0].limits, minutes });
    const tracks = { label: text("Learning tracks", "المسارات التعليمية"), count: 4, rule: null };
    const { plans: read } = completeValues({
      plans: [
        { ...before[0], items: [tracks], limits: old({ quran: 20, faith: 90 }) },
        { ...before[1], limits: old({ quran: 20, faith: null }) },
      ],
    });
    assert.deepEqual(read[0].items, []);
    // The first custom plan, and a coupon that was a part of a plan
    const first = completeValues({
      plans: [{ ...before[0], coupon: { code: "OLD", percent: 10, until: null } }],
      custom: { name: text("Mine"), trackCents: 400, maxChildren: 3, hidden: true, limits: {} },
    });
    assert.ok(!("coupon" in first.plans[0]));
    assert.deepEqual([first.custom.name.en, first.custom.maxChildren], ["Mine", 3]);
    assert.deepEqual(Object.keys(first.custom), Object.keys(completeValues().custom));
    // One without a number gets the most of the others
    assert.deepEqual(read[0].limits.minutes, { ...onEachPlanet(90), quran: 20 });
    assert.deepEqual(read[1].limits.minutes, { ...onEachPlanet(null), quran: 20 });
    // Saved while there was one number for all the planets
    const one = completeValues({
      plans: [{ ...before[0], limits: old(45) }],
      free: { ...completeValues().free, limits: old(null) },
    });
    assert.deepEqual(one.plans[0].limits.minutes, onEachPlanet(45));
    assert.deepEqual(one.free.limits.minutes, onEachPlanet(null));
  });
});
