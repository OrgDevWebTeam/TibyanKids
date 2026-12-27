// The PayPal account that gets the money (docs/contracts/admin-payments.md). PayPal itself is a fake
// at the level of fetch, so the real client is tested too.
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { api, makeStaff, registerParent, startTestApp, stopTestApp } from "../../helpers/api.js";

const PASSWORD = randomUUID();
const KEYS = { clientId: "A".repeat(40), clientSecret: "S".repeat(40) };
const HOOK = "https://api.example.com/api/v1/webhooks/paypal";
const realFetch = globalThis.fetch;
let app, admin, parent, User, PaymentSettings, AuditEvent, Payment, BillingAccount;
let usePayments, FROM_SERVER, refreshPayments, paymentMode;
let hooks, asked, known, refunds, refundAnswer, forbidden;

/** PayPal: it knows KEYS and keeps the webhooks. Everything else goes to our own test server. */
async function fakeFetch(url, options = {}) {
  const { host, pathname } = new URL(url);
  if (host !== "api-m.sandbox.paypal.com") {
    // Only our own test server: never the live PayPal, or anything else outside
    assert.match(host, /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/);
    return realFetch(url, options);
  }
  asked.push(`${options.method} ${pathname}`);
  if (pathname === "/v1/oauth2/token") {
    const basic = Buffer.from(`${KEYS.clientId}:${known}`).toString("base64");
    return options.headers.authorization === `Basic ${basic}`
      ? Response.json({ access_token: "token", expires_in: 3600 })
      : Response.json({ error: "invalid_client" }, { status: 401 });
  }
  if (pathname === "/v1/notifications/webhooks") {
    if (options.method === "GET") return Response.json({ webhooks: hooks });
    const hook = { id: "HOOK-1", ...JSON.parse(options.body) };
    hooks.push(hook);
    return Response.json(hook, { status: 201 });
  }
  if (pathname === "/v3/vault/setup-tokens") {
    const [kind] = Object.keys(JSON.parse(options.body).payment_source);
    if (kind === forbidden) return Response.json({ name: "NOT_AUTHORIZED" }, { status: 403 });
    const links = [{ rel: "approve", href: "https://www.sandbox.paypal.com/agreements/approve" }];
    return Response.json({ id: "SETUP-1", links }, { status: 201 });
  }
  if (pathname === "/v2/payments/captures/CAP-1/refund") {
    const { value } = JSON.parse(options.body).amount;
    const key = options.headers["paypal-request-id"];
    // The same key is the same refund, as at PayPal
    refunds.set(key, value);
    if (refundAnswer === "lost") throw new TypeError("fetch failed");
    if (typeof refundAnswer === "object")
      return Response.json({ details: [{ issue: refundAnswer.issue }] }, { status: 422 });
    return Response.json(refundBody(refundAnswer), { status: 201 });
  }
  if (pathname === "/v2/payments/refunds/REF-1") return Response.json(refundBody(refundAnswer));
  return Response.json({}, { status: 404 });
}
function refundBody(status) {
  const value = [...refunds.values()].reduce((sum, item) => sum + Number(item), 0).toFixed(2);
  return {
    id: "REF-1",
    status,
    seller_payable_breakdown: { total_refunded_amount: { value, currency_code: "USD" } },
  };
}

const PATH = "/admin/payments";
const get = async () => (await api(PATH, { token: admin.token })).json;
const values = async (changes = {}) => ({
  version: (await get()).version,
  mode: "sandbox",
  ...KEYS,
  cards: false,
  webhookUrl: HOOK,
  ...changes,
});
async function save(body, password = PASSWORD) {
  const { json } = await api("/admin/reauthentication", {
    method: "POST",
    token: admin.token,
    body: { path: "/payments", values: body },
  });
  return api(PATH, {
    method: "POST",
    token: admin.token,
    body: { ...body, password, confirmationId: json.confirmationId },
  });
}
const subscription = async () =>
  (await api("/families/me/subscription", { token: parent.token })).json;

before(async () => {
  await startTestApp();
  ({ default: app } = await import("../../../src/app.js"));
  ({ default: User } = await import("../../../src/features/accounts/models/User.js"));
  ({ default: PaymentSettings } =
    await import("../../../src/features/billing/models/PaymentSettings.js"));
  ({ default: AuditEvent } = await import("../../../src/shared/models/AuditEvent.js"));
  ({ default: Payment } = await import("../../../src/features/billing/models/Payment.js"));
  ({ default: BillingAccount } =
    await import("../../../src/features/billing/models/BillingAccount.js"));
  ({ usePayments, FROM_SERVER, refreshPayments, paymentMode } =
    await import("../../../src/features/billing/services/paymentAccount.js"));
  globalThis.fetch = fakeFetch;
  admin = await makeStaff("platform_admin");
  await User.updateOne(
    { _id: admin.id },
    { $set: { passwordHash: await bcrypt.hash(PASSWORD, 4) } },
  );
  parent = await registerParent();
});
after(async () => {
  globalThis.fetch = realFetch;
  await stopTestApp();
});
beforeEach(async () => {
  [hooks, asked, known] = [[], [], KEYS.clientSecret];
  [refunds, refundAnswer, forbidden] = [new Map(), "COMPLETED", null];
  await Promise.all([PaymentSettings.deleteMany({}), Payment.deleteMany({})]);
  usePayments(app.locals, FROM_SERVER);
});

describe("the PayPal account of the company", () => {
  it("is for platform admins only, and offers no real money on a test server", async () => {
    const other = await makeStaff("content_admin");
    assert.equal((await api(PATH, { token: other.token })).status, 403);
    assert.deepEqual((await get()).modes, ["off", "mock", "sandbox"]);
    assert.equal((await save(await values({ mode: "live" }))).status, 400);
  });

  it("saves the keys, connects PayPal's messages, and turns payments on at once", async () => {
    assert.equal((await subscription()).payments, "off");
    const res = await save(await values({ cards: true }));
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.deepEqual(
      [res.json.mode, res.json.clientId, res.json.hasSecret, res.json.hasWebhook],
      ["sandbox", KEYS.clientId, true, true],
    );
    assert.equal(hooks[0].url, HOOK);
    assert.equal(hooks[0].event_types.length, 6);
    const now = await subscription();
    assert.deepEqual([now.payments, now.cards], ["test", { clientId: KEYS.clientId }]);
    assert.equal(paymentMode(), "sandbox");

    // Again: the same webhook, and the secret stays when it is not typed
    const again = await save(await values({ clientSecret: null }));
    assert.equal(again.status, 200, JSON.stringify(again.json));
    assert.equal(hooks.length, 1);
    assert.equal((await subscription()).cards, null);
  });

  it("never gives the secret back, stores it encrypted and keeps it out of the audit log", async () => {
    const res = await save(await values());
    const saved = await PaymentSettings.findById("payments").select("+secret").lean();
    const events = await AuditEvent.find({ action: "payments.updated" }).lean();
    assert.ok(events.length >= 3);
    const everything = JSON.stringify([res.json, await get(), saved, events]);
    assert.ok(!everything.includes(KEYS.clientSecret));
    assert.ok(!JSON.stringify(events).includes(KEYS.clientId));
  });

  it("keeps the company's details, puts them on new receipts, and has no place for an IBAN", async () => {
    const company = {
      name: " Noor Learning LLC ",
      registrationNumber: "REG-77",
      taxNumber: "",
      address: "1 Main Street",
      email: "billing@noor.test",
    };
    const res = await save(await values({ company, bankAdded: true }));
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const kept = { ...company, name: "Noor Learning LLC", taxNumber: null };
    const { company: shown, bankAdded } = await get();
    assert.deepEqual([shown, bankAdded], [kept, true]);
    const { sellerNow } = await import("../../../src/features/billing/services/paymentAccount.js");
    assert.deepEqual(sellerNow(), kept);
    // Left out: they stay
    assert.equal((await save(await values({ cards: true }))).status, 200);
    assert.deepEqual((await get()).company, kept);

    const { receiptEmail } = await import("../../../src/shared/email/billingEmails.js");
    const { text } = receiptEmail({
      receiptNumber: "TK-2026-000001",
      paidAt: new Date(),
      planNames: { en: "Family", ar: "العائلة" },
      paidWith: "PayPal",
      amountCents: 1900,
      seller: kept,
      timeZone: "UTC",
      url: () => "https://example.com",
    });
    assert.match(text, /Sold by: Noor Learning LLC\nRegistration number: REG-77\nAddress: 1 Main/);
    assert.doesNotMatch(text, /Tax number/);

    const iban = { company: { ...company, iban: "DE00" } };
    assert.equal((await save(await values(iban))).status, 400);
    const wrong = { company: { ...company, email: "nobody" } };
    assert.equal((await save(await values(wrong))).status, 400);
  });

  it("another server uses the saved account from its next request", async () => {
    await save(await values());
    usePayments(app.locals, FROM_SERVER);
    assert.equal(app.locals.paypalClient, null);
    await refreshPayments(app.locals);
    await app.locals.paypalClient.checkKeys();
  });

  it("says when PayPal does not let the account save payment methods, or take cards", async () => {
    for (const [kind, cards, error] of [
      ["paypal", false, "vault_off"],
      ["card", true, "cards_refused"],
    ]) {
      forbidden = kind;
      const body = await values({ cards });
      const check = await api(`${PATH}/check`, { method: "POST", token: admin.token, body });
      assert.deepEqual([check.status, check.json.error], [400, error]);
      assert.equal((await save(body)).json.error, error);
    }
    // Without cards, their approval does not matter
    assert.equal((await save(await values())).status, 200);
  });

  it("refuses keys PayPal does not know, and saves nothing", async () => {
    known = "another";
    const check = await api(`${PATH}/check`, {
      method: "POST",
      token: admin.token,
      body: await values(),
    });
    assert.deepEqual([check.status, check.json.error], [400, "paypal_refused"]);
    assert.equal((await save(await values())).json.error, "paypal_refused");
    assert.equal(await PaymentSettings.countDocuments(), 0);
    assert.deepEqual(hooks, []);
  });

  it("needs the password, a new secret for a new client id, and our own https address", async () => {
    assert.equal((await save(await values(), "wrong")).json.error, "wrong_password");
    assert.deepEqual(asked, [], "PayPal is asked only after the password");
    assert.equal((await save(await values({ clientSecret: null }))).json.error, "keys_missing");
    for (const webhookUrl of ["http://a.com/api/v1/webhooks/paypal", "https://a.com/other"])
      assert.equal((await save(await values({ webhookUrl }))).status, 400);
  });

  it("does not move to another account while a payment is open, and says who must add a card", async () => {
    await BillingAccount.collection.insertOne({ familyId: "x", methods: [{ vaultId: "v" }] });
    assert.equal((await get()).savedMethods, 1);
    await Payment.collection.insertOne({ status: "pending", requestKey: "x" });
    assert.equal((await save(await values())).json.error, "payment_pending");
    await Payment.deleteMany({});
    assert.equal((await save(await values())).status, 200);
    const off = await save(await values({ mode: "off", clientSecret: null, webhookUrl: null }));
    assert.equal(off.status, 200, JSON.stringify(off.json));
    assert.equal((await subscription()).payments, "off");
    assert.ok(off.json.hasSecret, "turning it on again needs no keys");
  });

  it("refuses an old version", async () => {
    const old = await values();
    await save(old);
    assert.equal((await save({ ...old, cards: true })).json.error, "stale");
  });
});

describe("refunds by a platform admin", () => {
  const at = new Date();
  /** A payment by card in PayPal's sandbox, which is the account in use. */
  async function paid(more = {}) {
    if (paymentMode() !== "sandbox")
      assert.equal((await save(await values({ cards: true }))).status, 200);
    const { default: Family } = await import("../../../src/features/accounts/models/Family.js");
    const { planFrom } = await import("../../../src/features/billing/services/plans.js");
    const plan = planFrom({ key: "family", cycle: "monthly" });
    const family = await Family.findOne().select("_id").lean();
    return Payment.create({
      familyId: family._id,
      requestKey: randomUUID(),
      kind: "start",
      amountCents: 1900,
      currency: "USD",
      plan,
      change: { status: "active", plan, periodStart: at, periodEnd: at, anchorDay: 1 },
      status: "paid",
      mode: "sandbox",
      paidAt: at,
      receiptNumber: `TK-2026-${randomUUID().slice(0, 6)}`,
      paidWith: "Visa •••• 1234",
      captureId: "CAP-1",
      ...more,
    });
  }
  async function refund(payment, amountCents, refundedCents = 0, who = admin) {
    const path = `/revenue/payments/${payment._id}/refund`;
    const body = { amountCents, refundedCents };
    const { json } = await api("/admin/reauthentication", {
      method: "POST",
      token: who.token,
      body: { path, values: body },
    });
    return api("/admin" + path, {
      method: "POST",
      token: who.token,
      body: { ...body, password: PASSWORD, confirmationId: json.confirmationId },
    });
  }
  const read = (payment) => Payment.findById(payment._id).lean();
  const codeOf = ({ status, json }) => [status, json.error];

  it("gives back a part and then the rest, tells the parent once each, and audits it", async () => {
    const { default: Notification } =
      await import("../../../src/features/accounts/models/Notification.js");
    const { outbox } = await import("../../../src/shared/email/mailer.js");
    const payment = await paid();
    const first = await refund(payment, 500);
    assert.equal(first.status, 200, JSON.stringify(first.json));
    assert.equal(first.json.refund, "done");
    let saved = await read(payment);
    assert.deepEqual(
      [saved.status, saved.refundedCents, saved.refunds.length, saved.refundTry],
      ["paid", 500, 1, undefined],
    );
    // An admin who still sees the old list
    assert.deepEqual(codeOf(await refund(payment, 500)), [409, "stale"]);
    assert.deepEqual(codeOf(await refund(payment, 1401, 500)), [400, "too_much"]);
    assert.equal((await refund(payment, 1400, 500)).status, 200);
    saved = await read(payment);
    assert.deepEqual([saved.status, saved.refundedCents], ["refunded", 1900]);
    assert.deepEqual([...refunds.values()], ["5.00", "14.00"]);
    assert.deepEqual(codeOf(await refund(payment, 1, 1900)), [409, "not_refundable"]);

    // PayPal's own message about the same refund changes nothing
    const { onPayPalEvent } =
      await import("../../../src/features/billing/services/onPayPalEvent.js");
    await onPayPalEvent({
      event_type: "PAYMENT.CAPTURE.REFUNDED",
      resource: { custom_id: String(payment._id), ...refundBody("COMPLETED") },
    });
    assert.equal((await read(payment)).refunds.length, 2);
    assert.equal(await Notification.countDocuments({ type: "payment_refunded" }), 2);
    const mails = outbox.filter(({ email }) => email.text.includes("Your refund has been issued"));
    assert.equal(mails.length, 2);
    assert.match(mails[0].email.text, /Refunded: \$5\.00/);
    const events = await AuditEvent.find({ action: "payment.refunded" }).sort({ _id: 1 }).lean();
    assert.deepEqual(
      events.map(({ meta }) => [meta.oldValue, meta.newValue]),
      [
        ["0.00 USD", "5.00 USD"],
        ["5.00 USD", "19.00 USD"],
      ],
    );
  });

  it("goes on with a refund that got no answer, and never gives it back twice", async () => {
    const payment = await paid();
    refundAnswer = "lost";
    assert.deepEqual(codeOf(await refund(payment, 700)), [502, "refund_unclear"]);
    assert.equal((await read(payment)).refundedCents, 0);
    assert.deepEqual(codeOf(await refund(payment, 900)), [409, "refund_waiting"]);
    refundAnswer = "COMPLETED";
    assert.equal((await refund(payment, 700)).status, 200);
    assert.equal(refunds.size, 1);
    assert.equal((await read(payment)).refundedCents, 700);
  });

  it("shows a refund that waits, and counts it when PayPal is done", async () => {
    const payment = await paid();
    refundAnswer = "PENDING";
    assert.equal((await refund(payment, 1900)).json.refund, "waiting");
    const day = at.toISOString().slice(0, 10);
    const { json } = await api(`/admin/revenue/payments?from=${day}&to=${day}`, {
      token: admin.token,
    });
    assert.deepEqual(json.items[0].refund, {
      paymentId: String(payment._id),
      left: 1900,
      refunded: 0,
      waiting: 1900,
    });
    assert.ok(!JSON.stringify(json).includes("CAP-1"));
    refundAnswer = "COMPLETED";
    assert.equal((await refund(payment, 1900)).json.refund, "done");
    assert.equal(refunds.size, 1);
    assert.equal((await read(payment)).status, "refunded");
  });

  it("says why PayPal refused, and can be tried again", async () => {
    const payment = await paid();
    for (const [issue, code] of [
      ["REFUND_TIME_LIMIT_EXCEEDED", "refund_too_late"],
      ["PERMISSION_DENIED", "refund_refused"],
    ]) {
      refundAnswer = { issue };
      assert.deepEqual(codeOf(await refund(payment, 1900)), [409, code]);
    }
    assert.equal((await read(payment)).refundTry, undefined);
    refundAnswer = "COMPLETED";
    assert.equal((await refund(payment, 1900)).status, 200);
  });

  it("is for platform admins, and only for payments of the account in use", async () => {
    const payment = await paid();
    const other = await makeStaff("content_admin");
    assert.equal((await refund(payment, 100, 0, other)).status, 403);
    for (const more of [{ mode: "live" }, { status: "failed" }, { captureId: undefined }])
      assert.deepEqual(codeOf(await refund(await paid(more), 100)), [409, "not_refundable"]);
    assert.equal(refunds.size, 0);
  });
});
