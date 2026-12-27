// The Platform Admin's Subscriptions page (docs/contracts/admin-subscriptions.md)
import { it, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import BillingAccount from "../../../src/features/billing/models/BillingAccount.js";
import Family from "../../../src/features/accounts/models/Family.js";
import Payment from "../../../src/features/billing/models/Payment.js";
import User from "../../../src/features/accounts/models/User.js";
import { planFrom } from "../../../src/features/billing/services/plans.js";

await startTestApp();
after(stopTestApp);
await Promise.all([User.init(), Family.init(), BillingAccount.init()]);
const { atOneMoment, readAccounts } =
  await import("../../../src/features/billing/services/accountTypes.js");
const admin = await makeStaff("platform_admin");
const DAY = 86400000;
const inDays = (days) => new Date(Date.now() + days * DAY);
const id = () => new mongoose.Types.ObjectId();
let count = 0;
/** A parent with a family, straight in the database. `plan` and `more` describe a subscription. */
async function parent({
  name = "Parent " + ++count,
  plan,
  more = {},
  details,
  method = { provider: "paypal", label: "pa•••@example.com" },
  payments = [],
  ...user
} = {}) {
  const userId = id();
  const familyId = id();
  await User.collection.insertOne({
    _id: userId,
    name,
    email: `p${++count}@private.test`,
    role: "parent",
    status: "active",
    emailVerifiedAt: inDays(-count),
    ...user,
  });
  await Family.collection.insertOne({ _id: familyId, parentId: userId, name: "Family secret" });
  if (payments.length)
    await Payment.collection.insertMany(
      payments.map((payment, i) => ({
        familyId,
        requestKey: "key" + i,
        status: "paid",
        kind: "start",
        ...payment,
      })),
    );
  const methodId = id();
  if (plan)
    await BillingAccount.collection.insertOne({
      familyId,
      details,
      // The second one is saved but not used
      methods: method
        ? [
            { _id: methodId, vaultId: "VAULT-SECRET", ...method },
            { _id: id(), vaultId: "VAULT-SECRET", provider: "card", label: "Visa •••• 9999" },
          ]
        : [],
      defaultMethodId: method ? methodId : null,
      subscription: {
        status: "active",
        plan: planFrom({ cycle: "monthly", ...plan }),
        periodStart: inDays(-10),
        periodEnd: inDays(20),
        ...more,
      },
    });
  return String(userId);
}
const search = async (body = {}, who = admin) =>
  api("/admin/subscriptions/search", { method: "POST", token: who.token, body });
const rowOf = async (userId) =>
  (await search({ search: userId })).json.items.find((item) => item.id === userId);
const family = { key: "family" };

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({ role: "parent" }),
    Family.deleteMany({}),
    BillingAccount.deleteMany({}),
    Payment.deleteMany({}),
  ]);
});

it("is for platform admins only, and can only be read", async () => {
  await parent({ name: "Huda" });
  for (const role of ["teacher", "content_admin", "reviewer"]) {
    const res = await search({}, await makeStaff(role));
    assert.equal(res.status, 403);
    assert.doesNotMatch(JSON.stringify(res.json), /Huda/);
  }
  assert.equal((await search({}, await registerParent())).status, 403);
  assert.equal((await api("/admin/subscriptions/search", { method: "POST" })).status, 401);
  for (const method of ["GET", "POST", "PATCH", "DELETE"])
    assert.equal(
      (await api("/admin/subscriptions", { method, token: admin.token })).status,
      404,
      method,
    );
});

it("gives every parent one type by the rules of the plan, and the totals add up", async () => {
  const cases = [
    ["free", null, undefined],
    ["family", "active", { plan: family }],
    ["starter", "trialing", { plan: { key: "starter" }, more: { status: "trialing" } }],
    ["family", "past_due", { plan: family, more: { status: "past_due", periodEnd: inDays(-2) } }],
    [
      "family_plus",
      "cancelled",
      { plan: { key: "family_plus" }, more: { cancelledAt: inDays(-1) } },
    ],
    ["free", null, { plan: family, more: { cancelledAt: inDays(-9), periodEnd: inDays(-1) } }],
    ["free", "paused", { plan: family, more: { status: "paused", resumesAt: inDays(30) } }],
    // A pause that was chosen and has not started
    ["family", "active", { plan: family, more: { resumesAt: inDays(50) } }],
    ["free", "paused", { plan: family, more: { resumesAt: inDays(30), periodEnd: inDays(-1) } }],
    ["free", null, { plan: family, more: { status: "ended", endedAt: inDays(-3) } }],
    // Due now, and the billing job has not run yet
    ["family", "active", { plan: family, more: { periodEnd: inDays(-0.01) } }],
    [
      "custom",
      "active",
      {
        plan: {
          key: "custom",
          cycle: "six_months",
          children: 2,
          planets: { quran: 30 },
          oneToOne: 1,
          groupSessions: 0,
          teacherReview: true,
          levelUp: true,
        },
      },
    ],
  ];
  for (const [type, state, options] of cases) {
    const made = await parent(options);
    const row = await rowOf(made);
    assert.deepEqual([row.type, row.state], [type, state], JSON.stringify(options));
  }
  const { totals, total, types } = (await search()).json;
  assert.deepEqual(types, ["free", "starter", "family", "family_plus", "custom"]);
  assert.deepEqual(totals, {
    accounts: 12,
    onPlan: 7,
    types: { free: 5, starter: 1, family: 4, family_plus: 1, custom: 1 },
  });
  assert.equal(total, 12);
  assert.deepEqual((await atOneMoment((session) => readAccounts(session))).totals, totals);
  for (const type of types)
    assert.equal((await search({ type })).json.total, totals.types[type], type);
});

it("counts parents only, the same ones as Customers", async () => {
  await parent({ plan: family });
  await parent({ status: "suspended" });
  await parent({ emailVerifiedAt: null });
  await makeStaff("teacher");
  const { json } = await search();
  assert.equal(json.totals.accounts, 3);
  const customers = await api("/admin/users?scope=customers", { token: admin.token });
  assert.equal(customers.json.total, json.totals.accounts);
});

it("gives the same plan in a customer's details, and only there", async () => {
  const detail = async (userId, scope = "?scope=customers") =>
    (await api("/admin/users/" + userId + scope, { token: admin.token })).json.user;
  for (const [setup, plan] of [
    [{}, { type: "free", state: null }],
    [{ plan: family }, { type: "family", state: "active" }],
    [
      { plan: { key: "starter" }, more: { status: "trialing" } },
      { type: "starter", state: "trialing" },
    ],
    [
      { plan: family, more: { status: "paused" } },
      { type: "free", state: "paused" },
    ],
    [
      { plan: family, more: { status: "ended" } },
      { type: "free", state: null },
    ],
  ]) {
    const userId = await parent(setup);
    const user = await detail(userId);
    const { name, ...rest } = user.plan;
    assert.deepEqual(rest, plan);
    assert.ok(name.en && name.ar);
    const { type, state } = await rowOf(userId);
    assert.deepEqual({ type, state }, plan);
    assert.doesNotMatch(JSON.stringify(user), /VAULT|private\.test.*•/);
    assert.equal((await detail(userId, "")).plan, undefined);
  }
});

it("shows the agreed amount for the real period, and never zero for an unknown one", async () => {
  const free = await rowOf(await parent());
  assert.deepEqual(free.pays, { amount: 0, currency: "USD", cycle: null });
  assert.equal(free.payer, null);
  const yearly = await rowOf(await parent({ plan: { key: "family", cycle: "yearly" } }));
  assert.deepEqual(yearly.pays, { amount: 17100, currency: "USD", cycle: "yearly" });
  // Bought at an older price than the one sold now
  const old = { ...planFrom({ key: "family", cycle: "monthly" }), priceCents: 1250 };
  const earlier = await rowOf(await parent({ plan: family, more: { plan: old } }));
  assert.equal(earlier.pays.amount, 1250);
  const unknown = { ...old };
  delete unknown.priceCents;
  const lost = await rowOf(await parent({ plan: family, more: { plan: unknown } }));
  assert.deepEqual([lost.type, lost.pays], ["family", null]);
});

it("names the payer of the billing details, or says it is not known", async () => {
  const own = await rowOf(await parent({ name: "Huda", plan: family }));
  assert.deepEqual(own.payer, { type: "parent", name: "Huda" });
  const other = await rowOf(
    await parent({ name: "Rana", plan: family, details: { name: "Yusuf", city: "Secret city" } }),
  );
  assert.deepEqual(other.payer, { type: "parent", name: "Yusuf" });
  const none = await rowOf(await parent({ plan: family, method: null }));
  assert.deepEqual([none.type, none.payer, none.method], ["family", null, null]);
});

it("searches names, emails and ids in both languages, with the type", async () => {
  const layla = await parent({ name: "Layla Khalil", email: "layla.k@private.test", plan: family });
  const huda = await parent({ name: "هدى خليل", plan: { key: "starter" } });
  await parent({ name: "Omar (a.b)", email: "omar@private.test" });
  const found = async (body) => (await search(body)).json.items.map((item) => item.id);
  assert.deepEqual(await found({ search: "  LAYLA " }), [layla]);
  assert.deepEqual(await found({ search: "layla.K@" }), [layla]);
  assert.deepEqual(await found({ search: layla }), [layla]);
  assert.deepEqual(await found({ search: "هدى" }), [huda]);
  assert.equal((await found({ search: "(a.b)" })).length, 1);
  assert.equal((await found({ search: ".*" })).length, 0);
  assert.deepEqual(await found({ search: "khalil", type: "family" }), [layla]);
  assert.deepEqual(await found({ search: "khalil", type: "starter" }), []);
  const { json } = await search({ search: "khalil" });
  assert.deepEqual([json.total, json.totals.accounts, json.totals.onPlan], [1, 3, 2]);
  assert.equal((await found({ search: "   " })).length, 3);
});

it("shows what the plan is paid with: the kind, the card and its last digits", async () => {
  for (const method of [
    { provider: "card", brand: "VISA", label: "Visa •••• 1234" },
    { provider: "card", brand: "MASTERCARD", label: "Mastercard •••• 4444" },
    { provider: "paypal", brand: null, label: "sa•••@example.com" },
  ])
    assert.deepEqual((await rowOf(await parent({ plan: family, method }))).method, method);
  // An ended plan is paid with nothing
  const ended = await rowOf(await parent({ plan: family, more: { status: "ended" } }));
  assert.equal(ended.method, null);
});

it("counts as paying only parents whose money came in for the time that is open", async () => {
  const pay = (days, amountCents, more) => ({
    receiptNumber: `TK-2026-1${String(++count).padStart(5, "0")}`,
    paidAt: inDays(days),
    amountCents,
    currency: "USD",
    ...more,
  });
  const coupon = { code: "WELCOME", percent: 100, offCents: 1900 };
  const half = { code: "HALF", percent: 50, offCents: 950 };
  const cases = {
    whole: [true, { payments: [pay(-10, 1900)] }],
    half: [true, { more: { paidCents: 950 }, payments: [pay(-10, 950, { coupon: half })] }],
    cancelled: [true, { more: { cancelledAt: new Date() }, payments: [pay(-10, 1900)] }],
    free: [false, { more: { paidCents: 0 }, payments: [pay(-10, 0, { coupon })] }],
    // Paid for an older plan, and this one began with a coupon for all of it
    again: [false, { more: { paidCents: 0 }, payments: [pay(-90, 1900), pay(-10, 0, { coupon })] }],
    refunded: [false, { payments: [pay(-10, 1900, { status: "refunded", refundedCents: 1900 })] }],
    test: [false, { payments: [pay(-10, 1900, { mode: "sandbox" })] }],
    trial: [false, { more: { status: "trialing" } }],
    overdue: [false, { more: { status: "past_due" }, payments: [pay(-40, 1900)] }],
    given: [false, { more: { granted: true, paidCents: 0 } }],
    never: [false, {}],
  };
  const rows = {};
  for (const [name, [paying, options]] of Object.entries(cases)) {
    rows[name] = await rowOf(await parent({ plan: family, ...options }));
    assert.equal(rows[name].paying, paying, name);
  }
  const { json } = await search();
  assert.deepEqual(json.paying, { total: 3, types: { family: 3 } });
  assert.equal(json.totals.onPlan, 11);

  // What was charged, with its coupon, beside the agreed price
  assert.deepEqual(
    [rows.half.pays.amount, rows.half.receipt.amount, rows.half.receipt.coupon],
    [1900, 950, half],
  );
  assert.deepEqual([rows.free.receipt.amount, rows.free.paymentStartedAt], [0, null]);
  assert.equal(rows.again.paymentStartedAt, null);
  // The plan is activated all the same, and the row says by which coupon and what is paid next
  const by = { code: "WELCOME", percent: 100 };
  for (const name of ["free", "again"]) {
    assert.deepEqual(rows[name].activated.coupon, by, name);
    assert.equal(rows[name].activated.at, rows[name].receipt.paidAt, name);
    assert.equal(rows[name].nextPayment.amount, 1900, name);
    assert.ok(new Date(rows[name].nextPayment.at) > new Date(), name);
  }
  assert.equal(rows.whole.activated.coupon, null);
  assert.deepEqual([rows.never.activated, rows.given.nextPayment], [null, null]);
  assert.equal(rows.cancelled.nextPayment, null);
  assert.ok(rows.whole.paymentStartedAt);

  const next = { code: "NEXT", percent: 25 };
  const waiting = { plan: family, more: { coupon: next } };
  assert.deepEqual((await rowOf(await parent(waiting))).nextCoupon, next);
  waiting.more = { coupon: next, cancelledAt: new Date() };
  assert.equal((await rowOf(await parent(waiting))).nextCoupon, null);
});

it("shows the last receipt, and when the payments of the plan began", async () => {
  const pay = (number, days, more) => ({
    receiptNumber: "TK-2026-" + number,
    paidAt: inDays(days),
    ...more,
  });
  const failed = { status: "failed", paidAt: null };
  const days = (at) => Math.round((Date.now() - new Date(at)) / DAY);
  // Started, stopped, started again and renewed
  const again = await parent({
    plan: family,
    payments: [
      pay("000001", -300),
      pay("000002", -40),
      pay("000003", -10, { kind: "renewal" }),
      failed,
    ],
  });
  const row = await rowOf(again);
  assert.equal(days(row.paymentStartedAt), 40);
  assert.deepEqual([row.receipt.number, row.receipt.refunded], ["TK-2026-000003", false]);
  assert.equal(days(row.receipt.paidAt), 10);
  // After a free trial the first payment is a renewal
  const trial = { plan: family, more: { status: "trialing" } };
  const tried = await parent({ plan: family, payments: [pay("000004", -5, { kind: "renewal" })] });
  assert.equal(days((await rowOf(tried)).paymentStartedAt), 5);
  const trying = await rowOf(await parent({ ...trial, payments: [failed] }));
  assert.deepEqual([trying.paymentStartedAt, trying.receipt], [null, null]);
  // An ended plan keeps its receipt, and nothing is being paid
  const ended = await rowOf(
    await parent({
      plan: family,
      more: { status: "ended" },
      payments: [pay("000005", -90, { status: "refunded" })],
    }),
  );
  assert.deepEqual([ended.paymentStartedAt, ended.receipt.refunded], [null, true]);

  const found = async (number) =>
    (await search({ search: number })).json.items.map((item) => item.id);
  assert.deepEqual(await found("tk-2026-000001"), [again]);
  assert.deepEqual(await found("TK-2026-999999"), []);
});

it("pages without repeating or missing anyone, the last to start paying first", async () => {
  const same = inDays(-5);
  for (let i = 0; i < 18; i++)
    await parent(
      i % 2
        ? {}
        : {
            plan: family,
            payments: [
              { receiptNumber: "TK-2026-1000" + (10 + i), paidAt: i % 3 ? same : inDays(-i) },
            ],
          },
    );
  const seen = [];
  for (const page of [1, 2, 3]) {
    const { json } = await search({ page });
    assert.deepEqual([json.pages, json.total, json.items.length], [3, 18, page === 3 ? 2 : 8]);
    seen.push(...json.items);
  }
  assert.equal(new Set(seen.map((item) => item.id)).size, 18);
  const order = seen.map((item) => [item.paymentStartedAt ?? "", item.id].join());
  assert.deepEqual(order, [...order].sort().reverse());
  const beyond = (await search({ page: 9 })).json;
  assert.deepEqual([beyond.items.length, beyond.pages], [0, 3]);
});

it("refuses bad input and a page big enough to be an export", async () => {
  for (const body of [
    { limit: 51 },
    { limit: 0 },
    { page: 0 },
    { page: 1.5 },
    { type: "pro" },
    { search: { $ne: "" } },
    { search: "x".repeat(101) },
    { extra: 1 },
  ])
    assert.equal((await search(body)).status, 400, JSON.stringify(body));
});

it("answers with what the table shows and nothing else, and changes nothing", async () => {
  await AuditEvent.collection.deleteMany({});
  await parent({ name: "Huda", plan: family, details: { name: "Huda", street: "Secret street" } });
  const before = JSON.stringify(await BillingAccount.find().lean());
  const { json } = await search({ search: "huda" });
  assert.deepEqual(Object.keys(json.items[0]).sort(), [
    "activated",
    "id",
    "method",
    "name",
    "nextCoupon",
    "nextPayment",
    "payer",
    "paying",
    "paymentStartedAt",
    "pays",
    "receipt",
    "state",
    "type",
  ]);
  assert.doesNotMatch(
    JSON.stringify(json),
    /private\.test|secret|vault|child|children|email|familyId/i,
  );
  assert.equal(JSON.stringify(await BillingAccount.find().lean()), before);
  assert.equal(await Payment.countDocuments(), 0);
});

it("stays quick with ten thousand parents", async () => {
  const users = [];
  const families = [];
  const billing = [];
  const payments = [];
  const plans = ["starter", "family", "family_plus"].map((key) =>
    planFrom({ key, cycle: "monthly" }),
  );
  for (let i = 0; i < 10000; i++) {
    const [userId, familyId] = [id(), id()];
    users.push({
      _id: userId,
      name: "Parent " + i,
      email: `big${i}@private.test`,
      role: "parent",
      status: "active",
      emailVerifiedAt: inDays(-i / 24),
    });
    families.push({ _id: familyId, parentId: userId, name: "F" });
    if (i % 3 === 0) {
      payments.push({
        familyId,
        kind: "start",
        status: "paid",
        receiptNumber: "TK-2026-" + String(200000 + i),
        paidAt: inDays(-i / 24),
      });
      billing.push({
        familyId,
        methods: [{ _id: id(), vaultId: "v", label: "x" }],
        subscription: {
          status: "active",
          plan: plans[i % 9 ? (i % 9 === 3 ? 0 : 1) : 2],
          periodStart: inDays(-1),
          periodEnd: inDays(9),
        },
      });
    }
  }
  await User.collection.insertMany(users);
  await Family.collection.insertMany(families);
  await BillingAccount.collection.insertMany(billing);
  await Payment.collection.insertMany(payments);
  const started = performance.now();
  const { json } = await search({ search: "parent 99", type: "family", page: 2 });
  const ms = performance.now() - started;
  assert.equal(json.totals.accounts, 10000);
  assert.equal(json.totals.onPlan, billing.length);
  assert.ok(json.total > 8);
  console.error(`10,000 parents: ${Math.round(ms)} ms`);
  assert.ok(ms < 2000, `${ms} ms`);
});
