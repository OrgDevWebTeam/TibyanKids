// The Platform Admin's Revenue page (docs/contracts/admin-revenue.md). The expected totals are added
// by hand from the amounts written beside them.
import { it, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";
import BillingAccount from "../../../src/features/billing/models/BillingAccount.js";
import Coupon from "../../../src/features/billing/models/Coupon.js";
import Family from "../../../src/features/accounts/models/Family.js";
import Payment from "../../../src/features/billing/models/Payment.js";
import PlatformSettings from "../../../src/shared/models/PlatformSettings.js";
import User from "../../../src/features/accounts/models/User.js";
import { planFrom } from "../../../src/features/billing/services/plans.js";

await startTestApp();
after(stopTestApp);
const { addDays, dayOf, startOfDay } = await import("../../../src/shared/days.js");
const { onPayPalEvent } = await import("../../../src/features/billing/services/onPayPalEvent.js");
const { default: config } = await import("../../../src/shared/settings/env.js");
await Payment.init();

const ZONE = "Asia/Amman";
const admin = await makeStaff("platform_admin");
const id = () => new mongoose.Types.ObjectId();
const today = () => dayOf(new Date(), ZONE);
/** Noon in Amman, some days ago. */
const daysAgo = (days) => new Date(+startOfDay(addDays(today(), -days), ZONE) + 12 * 3600000);
const noon = (day) => new Date(+startOfDay(day, ZONE) + 12 * 3600000);
let count = 0;
// A saved version never goes back, so a server ignores an older one
let version = 0;
async function parent(verifiedAt = daysAgo(400)) {
  const [userId, familyId] = [id(), id()];
  count += 1;
  await User.collection.insertOne({
    _id: userId,
    name: "Secret name",
    email: `r${count}@private.test`,
    role: "parent",
    status: "active",
    emailVerifiedAt: verifiedAt,
  });
  await Family.collection.insertOne({ _id: familyId, parentId: userId, name: "F" });
  return familyId;
}
async function pay(familyId, amountCents, paidAt, more = {}) {
  const _id = id();
  const plan = planFrom({ key: "family", cycle: "monthly" });
  await Payment.collection.insertOne({
    _id,
    familyId,
    requestKey: String(_id),
    kind: "start",
    amountCents,
    currency: "USD",
    plan,
    change: { status: "active", plan, periodStart: paidAt, periodEnd: paidAt, anchorDay: 1 },
    status: "paid",
    mode: "live",
    paidAt,
    createdAt: paidAt,
    updatedAt: paidAt,
    refundedCents: 0,
    billedTo: { name: "Secret payer" },
    ...more,
  });
  return _id;
}
const get = (query = "", who = admin) => api("/admin/revenue" + query, { token: who.token });
const custom = async (from, to) => (await get(`?from=${from}&to=${to}`)).json;
const sumOf = (points) => points.reduce((sum, point) => sum + point.amount, 0);

it("keeps historical paid dates and refunds when captures repeat after family deletion", async () => {
  const paidAt = daysAgo(5);
  for (const status of ["paid", "refunded"]) {
    const payment = await pay(null, 1900, paidAt, {
      status,
      refundedCents: status === "paid" ? 0 : 1900,
      billedTo: null,
    });
    await onPayPalEvent({
      event_type: "PAYMENT.CAPTURE.COMPLETED",
      resource: { custom_id: String(payment) },
    });
    const saved = await Payment.findById(payment);
    assert.equal(+saved.paidAt, +paidAt);
    assert.equal(saved.status, status);
  }
});

it("applies concurrent cumulative refund notices only once without losing the larger total", async () => {
  const payment = await pay(await parent(), 1900, daysAgo(5));
  const refund = (value) =>
    onPayPalEvent({
      event_type: "PAYMENT.CAPTURE.REFUNDED",
      resource: {
        custom_id: String(payment),
        create_time: daysAgo(1).toISOString(),
        seller_payable_breakdown: { total_refunded_amount: { value } },
      },
    });
  await Promise.all(["5.00", "19.00", "5.00", "19.00"].map(refund));
  const saved = await Payment.findById(payment);
  assert.equal(saved.status, "refunded");
  assert.equal(saved.refundedCents, 1900);
  assert.equal(
    saved.refunds.reduce((sum, item) => sum + item.amountCents, 0),
    1900,
  );
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({ role: "parent" }),
    Family.deleteMany({}),
    BillingAccount.deleteMany({}),
    Payment.deleteMany({}),
    PlatformSettings.deleteMany({}),
  ]);
  version += 1;
  await PlatformSettings.create({ version, values: { timeZone: ZONE } });
});

it("is for platform admins only, to read only, and names nobody", async () => {
  await pay(await parent(), 1900, daysAgo(1));
  for (const role of ["teacher", "content_admin", "reviewer"]) {
    const res = await get("", await makeStaff(role));
    assert.equal(res.status, 403);
    assert.equal(res.json.values, undefined);
  }
  assert.equal((await get("", await registerParent())).status, 403);
  assert.equal((await api("/admin/revenue")).status, 401);
  for (const method of ["POST", "PATCH", "DELETE"])
    assert.equal((await api("/admin/revenue", { method, token: admin.token })).status, 404);
  const before = JSON.stringify(await Payment.find().lean());
  const { json } = await get();
  assert.doesNotMatch(JSON.stringify(json), /secret|private|paypal|family|child|email/i);
  assert.equal(JSON.stringify(await Payment.find().lean()), before);
});

it("counts money that was really received, once, less what was given back", async () => {
  const [a, b, c] = [await parent(), await parent(), await parent()];
  await pay(a, 1900, daysAgo(40));
  await pay(a, 1900, daysAgo(10));
  await pay(b, 17100, daysAgo(9));
  // Paid 29.00 and given back 5.50 and then the rest: it was still received
  await pay(c, 2900, daysAgo(8), {
    status: "refunded",
    refundedCents: 2900,
    refunds: [
      { amountCents: 550, at: daysAgo(7) },
      { amountCents: 2350, at: daysAgo(6) },
    ],
  });
  for (const more of [
    { status: "failed" },
    { status: "pending", paidAt: null },
    { status: "failed", paidAt: null },
    { mode: "sandbox" },
    { mode: "mock" },
  ])
    await pay(await parent(), 5000, daysAgo(5), more);
  // From before the mode was kept: not known to be real
  const unmarked = await pay(await parent(), 7000, daysAgo(5));
  await Payment.collection.updateOne({ _id: unmarked }, { $unset: { mode: "" } });

  const { json } = await get();
  // 19 + 19 + 171 + 29 - 5.50 - 23.50 = 209.00
  assert.equal(json.values.revenue, 20900);
  assert.equal(json.values.payments, 4);
  assert.equal(json.values.subscribedUsers, 3);
  assert.equal(json.unknownPayments, 1);
  assert.equal(json.currency, "USD");
  assert.equal(json.test, false);
  assert.equal(sumOf(json.points), 20900);
});

it("lists the payments and refunds behind the total, the last first", async () => {
  const family = await parent();
  await pay(family, 1900, daysAgo(8), {
    receiptNumber: "TK-2026-000001",
    paidWith: "Visa •••• 1234",
    refundedCents: 700,
    refunds: [
      { amountCents: 500, at: daysAgo(4) },
      { amountCents: 200, at: daysAgo(2) },
    ],
  });
  await pay(family, 900, daysAgo(3), { kind: "renewal" });
  // Its family is gone, and the money is not
  await pay(null, 2900, daysAgo(5));
  for (const more of [{ status: "failed" }, { mode: "mock" }, { currency: "JOD" }])
    await pay(await parent(), 5000, daysAgo(3), more);
  const list = async (from, page = "") =>
    (await get(`/payments?from=${addDays(today(), -from)}&to=${today()}${page}`)).json;

  const all = await list(9);
  assert.deepEqual(
    all.items.map(({ type, amount, customer }) => [type, amount, customer]),
    [
      ["refund", -200, "Secret name"],
      ["renewal", 900, "Secret name"],
      ["refund", -500, "Secret name"],
      ["start", 2900, null],
      ["start", 1900, "Secret name"],
    ],
  );
  const { receipt, paidWith, plan } = all.items[4];
  assert.deepEqual([receipt, paidWith, plan], ["TK-2026-000001", "Visa •••• 1234", "family"]);
  assert.equal(new Set(all.items.map((item) => item.id)).size, 5);
  assert.doesNotMatch(JSON.stringify(all), /@|payer|familyId|captureId/i);
  // Whatever the days, the records add up to the revenue shown for them
  for (const from of [9, 4, 2]) {
    const { items } = await list(from);
    const { values } = await custom(addDays(today(), -from), today());
    assert.equal(sumOf(items), values.revenue);
  }

  for (let i = 0; i < 7; i++) await pay(family, 100, daysAgo(1));
  const [first, second] = [await list(9), await list(9, "&page=2")];
  assert.deepEqual([first.total, first.pages, first.items.length], [12, 2, 10]);
  assert.equal(second.items.length, 2);
  assert.equal((await list(9, "&page=9")).items.length, 0);

  for (const bad of ["", "?from=2026-03-02&to=2026-03-01", "?from=2026-01-01&to=2026-01-02&page=0"])
    assert.equal((await get("/payments" + bad)).status, 400, bad);
  assert.equal((await get("/payments", await makeStaff("reviewer"))).status, 403);
});

it("puts a refund on its own day, also when that makes the day negative", async () => {
  const family = await parent();
  await pay(family, 1900, daysAgo(20), {
    refundedCents: 700,
    refunds: [{ amountCents: 700, at: daysAgo(3) }],
  });
  const paid = await custom(addDays(today(), -20), addDays(today(), -19));
  assert.deepEqual([paid.values.revenue, paid.values.payments], [1900, 1]);
  const back = await custom(addDays(today(), -4), addDays(today(), -2));
  assert.deepEqual([back.values.revenue, back.values.payments, back.empty], [-700, 0, false]);
  assert.deepEqual(
    back.points.map((point) => point.amount),
    [0, -700, 0],
  );
  // One from before refunds had a date counts when the payment last changed
  await Payment.deleteMany({});
  await pay(family, 1900, daysAgo(20), { refundedCents: 400, updatedAt: daysAgo(2) });
  assert.equal((await custom(addDays(today(), -2), today())).values.revenue, -400);
});

it("keeps the day of a refund from PayPal, once for each, and the mode of a payment", async () => {
  const payment = await pay(await parent(), 1900, daysAgo(5));
  const refund = (total, time) =>
    onPayPalEvent({
      event_type: "PAYMENT.CAPTURE.REFUNDED",
      resource: {
        custom_id: String(payment),
        create_time: time.toISOString(),
        seller_payable_breakdown: { total_refunded_amount: { value: total } },
      },
    });
  await refund("5.00", daysAgo(4));
  await refund("5.00", daysAgo(4));
  await refund("19.00", daysAgo(1));
  await refund("5.00", daysAgo(4));
  const saved = await Payment.findById(payment);
  assert.deepEqual([saved.status, saved.refundedCents, saved.mode], ["refunded", 1900, "live"]);
  assert.deepEqual(
    saved.refunds.map(({ amountCents, at }) => [amountCents, +at]),
    [
      [500, +daysAgo(4)],
      [1400, +daysAgo(1)],
    ],
  );
  const { points } = await custom(addDays(today(), -5), today());
  assert.deepEqual(
    points.map((point) => point.amount),
    [1900, -500, 0, 0, -1400, 0],
  );
});

it("counts only what was charged with a coupon, and never a payment it made free", async () => {
  const half = { code: "HALF", percent: 50, offCents: 950 };
  const whole = { code: "WHOLE", percent: 100, offCents: 1900 };
  await pay(await parent(), 1900, daysAgo(3));
  await pay(await parent(), 950, daysAgo(3), { coupon: half });
  await pay(await parent(), 950, daysAgo(2), {
    coupon: half,
    status: "refunded",
    refundedCents: 950,
    refunds: [{ amountCents: 950, at: daysAgo(1) }],
  });
  const free = await parent();
  await pay(free, 0, daysAgo(2), { coupon: whole });
  await pay(await parent(), 950, daysAgo(2), { coupon: half, status: "failed", paidAt: null });
  const { json } = await get();
  // 1900 + 950 + 950 - 950
  assert.deepEqual(
    [json.values.revenue, json.values.payments, json.values.subscribedUsers],
    [2850, 3, 3],
  );
  assert.deepEqual(json.coupons, { payments: 3, free: 1, off: 3800, charged: 950 });
  const list = await api(`/admin/revenue/payments?from=${addDays(today(), -9)}&to=${today()}`, {
    token: admin.token,
  });
  assert.equal(sumOf(list.json.items), 2850);
  assert.deepEqual(
    list.json.items.map(({ amount, coupon }) => [amount, coupon?.code]).sort(([a], [b]) => a - b),
    [
      [-950, undefined],
      [950, "HALF"],
      [950, "HALF"],
      [1900, undefined],
    ],
  );

  await Coupon.create(
    [half, whole].map(({ code, percent }) => ({ code, percent, startsAt: daysAgo(9), used: 1 })),
  );
  const { coupons } = (await api("/admin/coupons", { token: admin.token })).json;
  assert.deepEqual(Object.fromEntries(coupons.map(({ code, money }) => [code, money])), {
    HALF: { payments: 2, free: 0, off: 1900, charged: 950 },
    WHOLE: { payments: 1, free: 1, off: 1900, charged: 0 },
  });
  await Coupon.deleteMany({});

  // The first money of that family counts it, not its free start
  await pay(free, 1900, daysAgo(1), { kind: "renewal" });
  assert.equal((await get()).json.values.subscribedUsers, 4);
});

it("never adds two currencies, and says what it left out", async () => {
  await pay(await parent(), 1900, daysAgo(2));
  // 12.500 and 7.250 dinars, in fils
  const dinars = await pay(await parent(), 12500, daysAgo(2), { currency: "JOD" });
  await pay(await parent(), 7250, daysAgo(1), { currency: "JOD" });
  await Payment.collection.updateOne(
    { _id: dinars },
    { $set: { refundedCents: 1125, refunds: [{ amountCents: 1125, at: daysAgo(1) }] } },
  );
  const { json } = await get();
  assert.deepEqual([json.values.revenue, json.values.payments], [1900, 1]);
  assert.equal(sumOf(json.points), 1900);
  assert.deepEqual(json.otherCurrencies, [{ currency: "JOD", payments: 2, amount: 18625 }]);
  const only = await custom(addDays(today(), -1), today());
  assert.deepEqual([only.empty, only.values.revenue, only.otherCurrencies.length], [true, 0, 1]);
});

it("counts a parent once, at the first payment, and never a trial or an unpaid plan", async () => {
  const [paying, trial, overdue, later] = [
    await parent(),
    await parent(),
    await parent(),
    await parent(),
  ];
  for (const [familyId, status] of [
    [paying, "active"],
    [trial, "trialing"],
    [overdue, "past_due"],
  ])
    await BillingAccount.collection.insertOne({
      familyId,
      methods: [],
      subscription: { status, plan: planFrom({ key: "family", cycle: "monthly" }) },
    });
  await pay(paying, 1900, daysAgo(40));
  await pay(paying, 1900, daysAgo(9));
  await pay(overdue, 1900, daysAgo(9), { status: "failed", paidAt: null });
  // Was on a trial, then paid
  await pay(later, 1900, daysAgo(3));
  assert.equal((await get()).json.values.subscribedUsers, 2);
  const recent = await custom(addDays(today(), -9), today());
  assert.deepEqual([recent.values.payments, recent.values.subscribedUsers], [2, 1]);
  const plans = await api("/admin/subscriptions/search", {
    method: "POST",
    token: admin.token,
    body: {},
  });
  // The trial and the overdue plan are on a plan, and the last one's plan is not in this test
  assert.equal(plans.json.totals.onPlan, 3);
});

it("counts new parents by the day Subscriptions shows", async () => {
  await parent(daysAgo(6));
  await parent(daysAgo(3));
  await parent(null);
  await makeStaff("teacher");
  const { values } = await custom(addDays(today(), -4), today());
  assert.equal(values.newUsers, 1);
  const { json } = await get();
  assert.equal(json.values.newUsers, 2);
  assert.equal(json.openedOn, addDays(today(), -6));
  assert.deepEqual([json.range.from, json.range.to], [addDays(today(), -6), today()]);
});

it("cuts days at midnight in the platform's time zone", async () => {
  const family = await parent();
  const day = addDays(today(), -10);
  const midnight = +startOfDay(day, ZONE);
  // Midnight in Amman is 21:00 in UTC, the day before
  await pay(family, 100, new Date(midnight - 1));
  await pay(family, 20, new Date(midnight));
  await pay(family, 3, new Date(+startOfDay(addDays(day, 1), ZONE) - 1));
  await pay(family, 4000, startOfDay(addDays(day, 1), ZONE));
  assert.equal((await custom(day, day)).values.revenue, 23);
  const { points, values } = await custom(addDays(day, -1), addDays(day, 1));
  assert.deepEqual(
    points.map((point) => point.amount),
    [100, 23, 4000],
  );
  assert.equal(values.revenue, 4123);
  await PlatformSettings.updateOne({}, { "values.timeZone": "UTC", version: ++version });
  // The day in UTC starts and ends three hours later: it has the last two
  assert.equal((await custom(day, day)).values.revenue, 4003);
});

it("compares only with a whole period that existed", async () => {
  const old = await parent(daysAgo(60));
  const from = addDays(today(), -9);
  const before = addDays(today(), -19);
  await pay(old, 1000, noon(addDays(before, 1)));
  await pay(old, 1500, noon(addDays(from, 1)));
  const known = await custom(from, today());
  assert.deepEqual(
    [known.comparison.from, known.comparison.to, known.comparison.values.revenue],
    [before, addDays(from, -1), 1000],
  );
  assert.deepEqual([known.comparison.values.newUsers, known.values.newUsers], [0, 0]);
  // The platform opened in the middle of the days before
  await User.updateMany({ role: "parent" }, { emailVerifiedAt: noon(addDays(before, 1)) });
  const partly = await custom(from, today());
  assert.equal(partly.comparison.from, before);
  assert.equal(partly.comparison.values, null);
  assert.equal((await get()).json.comparison, null);
});

it("gives each named period its days, groups and points", async () => {
  await pay(await parent(daysAgo(800)), 1900, daysAgo(0));
  for (const period of ["week", "month", "year", "all"]) {
    const { json } = await get("?period=" + period);
    assert.equal(json.period, period);
    assert.equal(json.range.to, today());
    assert.equal(json.timeZone, ZONE);
    assert.equal(json.values.revenue, 1900);
    assert.equal(sumOf(json.points), 1900);
    assert.equal(json.grouping, { week: "day", month: "day" }[period] ?? "month");
    assert.equal(json.points[0].from, json.range.from);
    assert.equal(json.points.at(-1).to, json.range.to);
  }
  assert.equal((await get("?period=month")).json.range.from, today().slice(0, 8) + "01");
  assert.equal((await get()).json.period, "all");
});

it("refuses wrong, reversed, future and endless dates", async () => {
  const tomorrow = addDays(today(), 1);
  for (const query of [
    "?period=decade",
    "?from=2026-01-01",
    "?to=2026-01-01",
    "?from=2026-02-30&to=2026-03-01",
    "?from=01/02/2026&to=2026-03-01",
    "?from=2026-03-02&to=2026-03-01",
    `?from=${today()}&to=${tomorrow}`,
    "?from=1990-01-01&to=2026-01-01",
    "?period=week&from=2026-01-01&to=2026-01-02",
    "?extra=1",
  ])
    assert.equal((await get(query)).status, 400, query);
  assert.equal((await get(`?from=${today()}&to=${today()}`)).status, 200);
});

it("is empty without money, and says whether there ever was any", async () => {
  const nothing = (await get()).json;
  assert.deepEqual(
    [nothing.empty, nothing.hasRevenue, nothing.openedOn, nothing.points.length],
    [true, false, null, 1],
  );
  const family = await parent(daysAgo(30));
  await pay(family, 1900, daysAgo(20));
  const early = await custom("2020-01-01", "2020-01-31");
  assert.deepEqual([early.empty, early.hasRevenue, early.values.revenue], [true, true, 0]);
  assert.ok(early.range.to < early.openedOn);
  assert.equal((await custom(addDays(today(), -30), addDays(today(), -29))).values.newUsers, 1);
});

it("marks a new payment with the mode it was made in", async () => {
  const { pay: payNow } = await import("../../../src/features/billing/services/payments.js");
  const familyId = await parent();
  const methodId = id();
  const account = await BillingAccount.create({
    familyId,
    methods: [{ _id: methodId, vaultId: "V", label: "x", addedAt: new Date() }],
    defaultMethodId: methodId,
  });
  const plan = planFrom({ key: "starter", cycle: "monthly" });
  const now = new Date();
  const payment = await payNow(
    { charge: async () => ({ status: "failed", reason: "TEST" }) },
    account,
    {
      quote: {
        kind: "start",
        todayCents: 900,
        change: { status: "active", plan, periodStart: now, periodEnd: now, anchorDay: 1 },
      },
      requestKey: "k",
    },
  );
  assert.equal(payment.mode, config.paypalMode);
  assert.notEqual(payment.mode, "live");
});

it("stays quick with fifty thousand payments", async () => {
  const families = [];
  for (let i = 0; i < 200; i++) families.push(await parent(daysAgo(500)));
  const plan = planFrom({ key: "family", cycle: "monthly" });
  const rows = Array.from({ length: 50000 }, (_, i) => ({
    familyId: families[i % 200],
    requestKey: "bulk" + i,
    kind: "renewal",
    amountCents: 1901,
    currency: "USD",
    plan,
    status: "paid",
    mode: "live",
    paidAt: daysAgo(i % 490),
    refundedCents: 0,
  }));
  await Payment.collection.insertMany(rows);
  const started = performance.now();
  const { json } = await get();
  const ms = performance.now() - started;
  assert.equal(json.values.revenue, 95050000);
  assert.equal(sumOf(json.points), 95050000);
  assert.equal(json.values.subscribedUsers, 200);
  const { from, to } = json.range;
  const listed = performance.now();
  assert.equal((await get(`/payments?from=${from}&to=${to}`)).json.total, 50000);
  const listMs = performance.now() - listed;
  console.error(`50,000 payments: ${Math.round(ms)} ms, their list: ${Math.round(listMs)} ms`);
  assert.ok(ms < 3000, `${ms} ms`);
  assert.ok(listMs < 3000, `${listMs} ms`);
});
