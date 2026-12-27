import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Family from "../../../src/features/accounts/models/Family.js";
import {
  api,
  apiUrl,
  makeStaff,
  registerParent,
  startTestApp,
  stopTestApp,
} from "../../helpers/api.js";

let app;
let BillingAccount;
let Payment;
let Notification;
let runBilling;
let PayPalUnclear, paypalClientFrom;
let outbox;

/** A PayPal of our own: `next` says how the next payments end. Remembers ids, as PayPal does. */
let paypal;
let accounts = 0;
function fakePayPal() {
  const done = new Map();
  const fake = {
    next: [],
    charges: [],
    removed: [],
    startSetup: async ({ returnUrl, cancelUrl }) => {
      fake.setup = { returnUrl, cancelUrl };
      return { id: "SETUP", approveUrl: "https://paypal.test/approve" };
    },
    startCardSetup: async () => {
      fake.card = true;
      return { id: "CARD-SETUP" };
    },
    finishSetup: async (setupId) => {
      accounts += 1;
      fake.lastVault = `VAULT-${accounts}`;
      if (setupId === "CARD-SETUP") {
        const card = { label: "Visa •••• 1234", brand: "VISA", expiry: "2030-12" };
        return { provider: "card", vaultId: fake.lastVault, ...card };
      }
      return { vaultId: fake.lastVault, label: "pa•••@example.com" };
    },
    charge: async (payment) => {
      if (done.has(payment.paymentId)) return done.get(payment.paymentId);
      fake.charges.push(payment);
      const outcome = fake.next.shift() ?? "paid";
      const answer =
        outcome === "declined"
          ? { status: "failed", reason: "INSTRUMENT_DECLINED" }
          : { status: "paid", orderId: "O", captureId: `C-${payment.paymentId}` };
      done.set(payment.paymentId, answer);
      // The money was taken, but the answer never arrived
      if (outcome === "lost") throw new PayPalUnclear("no answer");
      return answer;
    },
    readOrder: async () => ({ status: "paid", orderId: "O", captureId: "C" }),
    removeMethod: async (vaultId) => void fake.removed.push(vaultId),
    isFromPayPal: async (headers) => headers["paypal-transmission-sig"] === "good",
  };
  return fake;
}

const ROOT = "/families/me/subscription";
const PLAN = { key: "family", cycle: "monthly" };
const DAY = 24 * 60 * 60 * 1000;

const call = (parent, path = "", method = "GET", body) =>
  api(`${ROOT}${path}`, { method, token: parent.token, body });

async function addAccount(parent) {
  assert.equal((await call(parent, "/methods", "POST", { language: "en" })).status, 201);
  const done = await call(parent, "/methods/finish", "POST");
  assert.equal(done.status, 200);
  return done.json;
}

async function change(parent, plan, overrides = {}) {
  const { json } = await call(parent, "/quote", "POST", { plan });
  return call(parent, "/change", "POST", {
    plan,
    requestId: randomUUID(),
    expectedTodayCents: json.quote?.todayCents ?? 0,
    ...overrides,
  });
}

async function subscribed(plan = PLAN) {
  const parent = await registerParent();
  await addAccount(parent);
  const res = await change(parent, plan);
  assert.equal(res.json.payment.status, "paid");
  return parent;
}

const view = async (parent) => (await call(parent)).json.subscription;
const periodEndOf = async (parent) => new Date((await view(parent)).periodEnd);
const later = (date, days = 0) => new Date(new Date(date).getTime() + days * DAY + 1000);
/** The emails this parent got whose English title is this one, once at least `count` are there. */
async function mailed(parent, title, count = 1) {
  const found = () =>
    outbox.filter(({ to, email }) => to === parent.email && email.subject === title);
  // Some go out after the answer
  for (let i = 0; i < 100 && found().length < count; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.equal(found().length, count, title);
  return found().at(-1).email.text;
}
const told = (parent, type) => Notification.countDocuments({ userId: parent.userId, type });

/** One of PayPal's messages to us. */
const message = (event, signature = "good") =>
  fetch(apiUrl("/webhooks/paypal"), {
    method: "POST",
    headers: { "content-type": "application/json", "paypal-transmission-sig": signature },
    body: JSON.stringify(event),
  });

before(async () => {
  await startTestApp();
  ({ default: app } = await import("../../../src/app.js"));
  ({ default: BillingAccount } =
    await import("../../../src/features/billing/models/BillingAccount.js"));
  ({ default: Payment } = await import("../../../src/features/billing/models/Payment.js"));
  ({ default: Notification } =
    await import("../../../src/features/accounts/models/Notification.js"));
  ({ runBilling } = await import("../../../src/features/billing/services/billingJob.js"));
  ({ PayPalUnclear } = await import("../../../src/features/billing/services/paypalAnswers.js"));
  ({ paypalClientFrom } = await import("../../../src/features/billing/services/paypalClient.js"));
  ({ outbox } = await import("../../../src/shared/email/mailer.js"));
  await Promise.all([BillingAccount.init(), Payment.init()]);
});
after(stopTestApp);
beforeEach(async () => {
  // Each test moves the clock: the plans of the tests before must not renew with it
  await BillingAccount.deleteMany({});
  await Payment.deleteMany({});
  paypal = fakePayPal();
  app.locals.paypalClient = paypal;
  app.locals.cardPayments = null;
});

describe("the parent's subscription", () => {
  it("is for parents only, and says when payments are off", async () => {
    const teacher = await makeStaff("teacher");
    assert.equal((await api(ROOT, { token: teacher.token })).status, 403);
    assert.equal((await api(ROOT)).status, 401);

    const parent = await registerParent();
    app.locals.paypalClient = null;
    const off = await call(parent);
    assert.equal(off.json.payments, "off");
    assert.equal(off.json.subscription, null);
    const refused = await call(parent, "/methods", "POST", { language: "en" });
    assert.equal(refused.status, 503);
    assert.equal(refused.json.error, "payments_off");
  });

  it("shows the plans to anyone, for the landing page", async () => {
    const { status, json } = await api("/plans");
    assert.equal(status, 200);
    const [starter] = json.plans;
    assert.equal(starter.key, "starter");
    assert.equal(starter.monthlyCents, 900);
    assert.equal(json.free.name.en, "Free");
    assert.ok(json.cycles.some(({ key }) => key === "yearly"));
    assert.equal(json.custom, undefined);
  });

  it("buys a plan, with a receipt", async () => {
    const parent = await registerParent();
    assert.equal((await change(parent, PLAN)).json.error, "no_method");

    const account = await addAccount(parent);
    assert.ok(paypal.setup.returnUrl.endsWith("/en/dashboard/subscription/paypal?result=approved"));
    assert.equal(account.methods.length, 1);
    assert.equal(account.methods[0].isDefault, true);

    const { status, json } = await change(parent, PLAN);
    assert.equal(status, 200);
    assert.equal(json.subscription.status, "active");
    assert.equal(json.subscription.nextPaymentCents, 1900);
    assert.match(json.payment.receiptNumber, /^TK-\d{4}-\d{6}$/);
    assert.equal(json.payment.paidWith, "PayPal (pa•••@example.com)");
    assert.equal(paypal.charges[0].amountCents, 1900);
    // PayPal's keys stay on the server
    assert.ok(!JSON.stringify(json).includes("VAULT"));

    assert.equal((await call(parent, "/payments")).json.payments.length, 1);
    const mail = outbox.findLast((item) => item.to === parent.email);
    assert.ok(mail.email.text.includes(json.payment.receiptNumber));
    assert.ok(mail.email.text.includes("$19.00"));
    const text = await mailed(parent, "Your subscription is active");
    assert.match(text, /Your Family plan is now active/);
    assert.match(text, /Renews on: /);
    // A locked phone shows the subject
    assert.doesNotMatch(mail.email.subject, /Family|19/);
  });

  it("takes the money once for one press, also when the answer is lost", async () => {
    const parent = await registerParent();
    await addAccount(parent);
    const requestId = randomUUID();
    paypal.next = ["lost"];
    const first = await change(parent, PLAN, { requestId });
    assert.equal(first.json.payment.status, "pending");
    assert.equal(first.json.paymentPending, true);
    assert.equal(first.json.subscription, null);

    // Another try is refused while nobody knows how the first one ended
    assert.equal((await change(parent, PLAN)).json.error, "payment_pending");

    const checked = await call(parent, "/check-payment", "POST");
    assert.equal(checked.json.payment.status, "paid");
    assert.equal(checked.json.subscription.status, "active");
    const again = await change(parent, PLAN, { requestId, expectedTodayCents: 1900 });
    assert.equal(again.json.payment.id, first.json.payment.id);
    assert.equal(paypal.charges.length, 1);
  });

  it("never charges two presses at once", async () => {
    const parent = await registerParent();
    await addAccount(parent);
    const all = await Promise.all([1, 2, 3].map(() => change(parent, PLAN)));
    assert.equal(all.filter((res) => res.json.payment?.status === "paid").length, 1);
    assert.equal(paypal.charges.length, 1);
  });

  it("leaves everything as it was when the payment is declined", async () => {
    const parent = await subscribed();
    paypal.next = ["declined"];
    const res = await change(parent, { key: "family_plus", cycle: "monthly" });
    assert.equal(res.json.payment.status, "failed");
    assert.equal(res.json.payment.receiptNumber, null);
    assert.equal(res.json.subscription.plan.key, "family");
  });

  it("refuses an amount the parent did not see, and a price in the request", async () => {
    const parent = await registerParent();
    await addAccount(parent);
    const other = await change(parent, PLAN, { expectedTodayCents: 100 });
    assert.equal(other.json.error, "price_changed");
    const own = await change(parent, { ...PLAN, priceCents: 1 }, { expectedTodayCents: 1 });
    assert.equal(own.status, 400);
    assert.equal(paypal.charges.length, 0);
  });

  it("buys a custom plan", async () => {
    const picked = {
      planets: { quran: 30, character: 10 },
      oneToOne: 3,
      groupSessions: 0,
      teacherReview: false,
      levelUp: true,
    };
    const custom = { key: "custom", cycle: "monthly", children: 2, ...picked };
    const parent = await subscribed(custom);
    const price = 2 * (200 + 2 * 200 + 8 * 50 + 3 * 300 + 100);
    assert.equal(paypal.charges[0].amountCents, price);
    const { plan } = await view(parent);
    assert.deepEqual(plan.picked, picked);
    assert.deepEqual(
      plan.items.map(({ kind, count }) => [kind, count]),
      [
        ["children", 2],
        ["minutes_quran", 30],
        ["minutes_character", 10],
        ["one_to_one", 3],
        ["level_up", null],
      ],
    );
    // The same picks are the same plan, and one more minute step is a bigger one
    assert.equal((await change(parent, custom)).status, 409);
    const more = { ...custom, planets: { ...picked.planets, quran: 35 } };
    assert.equal((await change(parent, more)).json.subscription.plan.picked.planets.quran, 35);
    for (const wrong of [
      { planets: { quran: 12 } },
      { planets: { moon: 10 } },
      { planets: { quran: 125 } },
      { oneToOne: 13 },
      { planets: {}, oneToOne: 0 },
      { levelUp: undefined },
    ])
      assert.equal(
        (await call(parent, "/quote", "POST", { plan: { ...custom, ...wrong } })).status,
        400,
        JSON.stringify(wrong),
      );
    assert.equal((await change(parent, { ...PLAN, children: 2 })).status, 400);
  });

  it("goes up at once, and down when the paid time ends", async () => {
    const parent = await subscribed();
    const up = await change(parent, { key: "family_plus", cycle: "monthly" });
    assert.equal(up.json.subscription.plan.key, "family_plus");
    assert.equal(paypal.charges[1].amountCents, 1000);

    const starter = { key: "starter", cycle: "monthly" };
    const down = await change(parent, starter);
    assert.equal(down.json.payment, null);
    assert.equal(down.json.subscription.plan.key, "family_plus");
    assert.equal(down.json.subscription.pendingPlan.key, "starter");
    assert.equal(down.json.subscription.nextPaymentCents, 900);
    assert.match(await mailed(parent, "Your plan has been changed"), /moved to the Family\+ plan/);
    assert.match(
      await mailed(parent, "Your plan change is scheduled"),
      /Plan: Starter\nStarts on: /,
    );

    const kept = await call(parent, "/pending-change", "DELETE");
    assert.equal(kept.json.subscription.pendingPlan, null);

    await change(parent, starter);
    await runBilling(paypal, later(await periodEndOf(parent)));
    const renewed = await view(parent);
    assert.equal(renewed.plan.key, "starter");
    assert.equal(renewed.pendingPlan, null);
    assert.equal(paypal.charges.at(-1).amountCents, 900);
  });
});

describe("cancelling and pausing", () => {
  it("stays open until the end of the paid time, then ends without a payment", async () => {
    const parent = await subscribed();
    const res = await call(parent, "/cancel", "POST", { reason: "too_expensive", details: "" });
    assert.equal(res.json.subscription.status, "cancelled");
    assert.equal(res.json.subscription.nextPaymentAt, null);

    const back = await call(parent, "/resume", "POST");
    assert.equal(back.json.subscription.status, "active");
    assert.match(
      await mailed(parent, "Your subscription has been cancelled"),
      /Plan: Family\nLast day: /,
    );
    assert.match(await mailed(parent, "Your subscription will continue"), /Amount: \$19\.00/);

    await call(parent, "/cancel", "POST", {});
    await runBilling(paypal, later(await periodEndOf(parent)));
    assert.equal(await view(parent), null);
    assert.equal(paypal.charges.length, 1);
    assert.equal(await told(parent, "subscription_ended"), 1);
    assert.match(await mailed(parent, "Your subscription has ended"), /Plan: Family\nEnded on: /);
    assert.equal((await call(parent, "/cancel", "POST", {})).json.error, "no_plan");
  });

  it("pauses from the end of the paid time, and starts again with a payment", async () => {
    const parent = await subscribed();
    const res = await call(parent, "/pause", "POST", { months: 2 });
    const { pausesAt, resumesAt } = res.json.subscription;
    assert.equal(res.json.subscription.status, "active");
    assert.match(
      await mailed(parent, "Your subscription will be paused"),
      /Last day: .+\nStarts again on: /,
    );

    await runBilling(paypal, later(pausesAt));
    const paused = await view(parent);
    assert.equal(paused.status, "paused");
    assert.equal(paused.nextPaymentAt, resumesAt);
    assert.equal(paypal.charges.length, 1);
    assert.equal((await call(parent, "/resume", "POST")).json.error, "payment_needed");

    await runBilling(paypal, later(resumesAt));
    const back = await view(parent);
    assert.equal(back.status, "active");
    assert.equal(back.periodStart, resumesAt);
    assert.equal(paypal.charges.length, 2);
  });

  it("starts again before the pause ends when the parent pays", async () => {
    const parent = await subscribed();
    assert.equal((await call(parent, "/pause", "POST", { months: 4 })).status, 400);
    await call(parent, "/pause", "POST", { months: 1 });
    await runBilling(paypal, later(await periodEndOf(parent)));
    const res = await change(parent, PLAN);
    assert.equal(res.json.payment.kind, "resume");
    assert.equal(res.json.subscription.status, "active");
  });
});

describe("renewing", () => {
  it("renews once, even when the job runs twice at the same time", async () => {
    const parent = await subscribed();
    const end = await periodEndOf(parent);
    await Promise.all([runBilling(paypal, later(end)), runBilling(paypal, later(end))]);
    assert.equal(paypal.charges.length, 2);
    assert.equal((await view(parent)).periodStart, end.toISOString());
    assert.match(await mailed(parent, "Your subscription has been renewed"), /Your Family plan/);
  });

  it("tries a failed payment twice more, three days apart, then ends the plan", async () => {
    const parent = await subscribed();
    const end = await periodEndOf(parent);
    paypal.next = ["declined", "declined", "declined"];

    await runBilling(paypal, later(end));
    const first = await view(parent);
    assert.equal(first.status, "past_due");
    assert.equal(await told(parent, "payment_failed"), 1);
    // Not again before its day
    await runBilling(paypal, later(end, 1));
    assert.equal(paypal.charges.length, 2);

    await runBilling(paypal, later(first.nextAttemptAt));
    await runBilling(paypal, later((await view(parent)).nextAttemptAt));
    assert.equal(await view(parent), null);
    assert.equal(paypal.charges.length, 4);

    // The audit log has the money and the end of the plan. The platform did them, not a person.
    const { _id: familyId } = await Family.findOne({ parentId: parent.userId }).lean();
    const payments = await Payment.distinct("_id", { familyId });
    const events = await AuditEvent.find({ targetId: { $in: [familyId, ...payments] } })
      .sort({ _id: 1 })
      .lean();
    const system = events.filter((event) => !event.actorId).map((event) => event.action);
    assert.deepEqual(system, [
      "billing.payment_received",
      "billing.payment_failed",
      "billing.payment_failed",
      "billing.payment_failed",
      "billing.plan_ended",
    ]);
  });

  it("pays an unpaid plan at once when the parent adds another account", async () => {
    const parent = await subscribed();
    const end = await periodEndOf(parent);
    paypal.next = ["declined"];
    await runBilling(paypal, later(end));
    const { subscription } = await addAccount(parent);
    assert.equal(subscription.status, "active");
    assert.equal(paypal.charges.at(-1).vaultId, paypal.lastVault);
    assert.equal(subscription.periodStart, end.toISOString());
  });

  it("settles a renewal whose answer was lost, without paying twice", async () => {
    const parent = await subscribed();
    const end = await periodEndOf(parent);
    paypal.next = ["lost"];
    await runBilling(paypal, later(end));
    assert.equal((await call(parent)).json.paymentPending, true);
    await runBilling(paypal, later(end, 0.02));
    assert.equal((await view(parent)).periodStart, end.toISOString());
    assert.equal(paypal.charges.length, 2);
  });

  for (const cycle of ["monthly", "yearly"]) {
    it(`reminds a family before a ${cycle} payment, once for each`, async () => {
      const parent = await subscribed({ key: "family", cycle });
      const end = await periodEndOf(parent);
      await runBilling(paypal, later(end, -10));
      assert.equal(await told(parent, "renewal_soon"), 0);
      await runBilling(paypal, later(end, -5));
      await runBilling(paypal, later(end, -4));
      assert.equal(await told(parent, "renewal_soon"), 1);
      const text = await mailed(parent, "Your subscription will renew soon");
      assert.match(text, /Plan: Family\nRenews on: .+\nAmount: \$/);
      // The next period has its own
      await runBilling(paypal, later(end));
      await runBilling(paypal, later(await periodEndOf(parent), -3));
      assert.equal(await told(parent, "renewal_soon"), 2);
    });
  }
});

describe("the saved PayPal accounts", () => {
  it("keeps the default while the plan renews", async () => {
    const parent = await subscribed();
    const firstVault = paypal.lastVault;
    const [first, second] = (await addAccount(parent)).methods;
    const refused = await call(parent, `/methods/${first.id}`, "DELETE");
    assert.equal(refused.json.error, "is_default");
    await call(parent, `/methods/${second.id}/default`, "PUT");
    const left = await call(parent, `/methods/${first.id}`, "DELETE");
    assert.deepEqual(
      left.json.methods.map(({ id }) => id),
      [second.id],
    );
    assert.deepEqual(paypal.removed, [firstVault]);
  });

  it("does not reach another family's account", async () => {
    const parent = await subscribed();
    const other = await registerParent();
    const { methods } = (await call(parent)).json;
    assert.equal((await call(other, `/methods/${methods[0].id}`, "DELETE")).status, 404);
  });

  it("saves what the receipts say", async () => {
    const parent = await registerParent();
    const details = {
      name: "Sara Test",
      email: "receipts@example.com",
      street: "1 Test Street",
      city: "Amman",
      country: "jo",
    };
    const saved = await call(parent, "/details", "PUT", details);
    assert.equal(saved.json.details.country, "JO");
    await addAccount(parent);
    const bought = await change(parent, PLAN);
    assert.equal(bought.json.payment.billedTo, "Sara Test");
    assert.ok(outbox.some((mail) => mail.to === details.email));
  });
});

describe("paying with a card", () => {
  it("is closed until the business account may take cards", async () => {
    const parent = await registerParent();
    assert.equal((await call(parent)).json.cards, null);
    const refused = await call(parent, "/methods", "POST", { language: "en", type: "card" });
    assert.equal(refused.status, 409);
    assert.equal(refused.json.error, "cards_off");
  });

  it("saves the card, pays, and renews with it without the parent", async () => {
    app.locals.cardPayments = { clientId: "public-id" };
    const parent = await registerParent();
    assert.deepEqual((await call(parent)).json.cards, { clientId: "public-id" });

    const started = await call(parent, "/methods", "POST", { language: "en", type: "card" });
    assert.equal(started.status, 201);
    assert.equal(started.json.setupToken, "CARD-SETUP");
    assert.equal(started.json.approveUrl, undefined);
    const { json } = await call(parent, "/methods/finish", "POST");
    const [method] = json.methods;
    assert.equal(json.methodId, method.id);
    assert.deepEqual(
      [method.provider, method.label, method.brand, method.expiry, method.isDefault],
      ["card", "Visa •••• 1234", "VISA", "2030-12", true],
    );
    assert.ok(!JSON.stringify(json).includes("VAULT"));

    const bought = await change(parent, PLAN);
    assert.equal(bought.json.payment.paidWith, "Visa •••• 1234");
    await runBilling(paypal, later(await periodEndOf(parent)));
    assert.deepEqual(
      paypal.charges.map(({ provider, renewal }) => [provider, renewal]),
      [
        ["card", false],
        ["card", true],
      ],
    );
  });

  it("takes PayPal and cards only, and shows an old pretend wallet as its card", async () => {
    app.locals.paypalClient = paypalClientFrom({ mode: "mock" });
    const parent = await registerParent();
    for (const type of ["google_pay", "apple_pay"])
      assert.equal((await call(parent, "/methods", "POST", { language: "en", type })).status, 400);
    await call(parent, "/methods", "POST", { language: "en" });
    await call(parent, "/methods/finish", "POST");
    // As the test payments saved it before
    await BillingAccount.collection.updateOne(
      { "methods.0": { $exists: true } },
      { $set: { "methods.0.provider": "google_pay", "methods.0.label": "Old (Visa •••• 1111)" } },
    );
    const { methods } = (await call(parent)).json;
    assert.deepEqual([methods[0].provider, methods[0].label], ["card", "Visa •••• 1111"]);
    const bought = await change(parent, PLAN);
    assert.equal(bought.status, 200, JSON.stringify(bought.json));
    assert.equal(bought.json.payment.paidWith, "Visa •••• 1111");
  });

  it("takes a pretend card by what it shows as, and declines the one ending in 0002", async () => {
    app.locals.paypalClient = paypalClientFrom({ mode: "mock" });
    app.locals.cardPayments = { clientId: null };
    const parent = await registerParent();
    const add = async (last_digits) => {
      const testCard = { brand: "MASTERCARD", last_digits, expiry: "2031-05" };
      const body = { language: "en", type: "card", testCard };
      assert.equal((await call(parent, "/methods", "POST", body)).status, 201);
      return (await call(parent, "/methods/finish", "POST")).json;
    };
    await add("0002");
    assert.equal((await change(parent, PLAN)).json.payment.status, "failed");
    const { methodId, methods } = await add("4444");
    const added = methods.find(({ id }) => id === methodId);
    assert.deepEqual([added.label, added.expiry], ["Mastercard •••• 4444", "2031-05"]);
    await call(parent, `/methods/${methodId}/default`, "PUT");
    assert.equal((await change(parent, PLAN)).json.payment.status, "paid");
  });

  it("refuses a card number in the request", async () => {
    app.locals.cardPayments = { clientId: "public-id" };
    const parent = await registerParent();
    const body = { language: "en", type: "card", number: "4111111111111111" };
    assert.equal((await call(parent, "/methods", "POST", body)).status, 400);
  });
});

describe("PayPal's messages", () => {
  it("refuses a message PayPal did not sign", async () => {
    assert.equal((await message({ event_type: "PAYMENT.CAPTURE.COMPLETED" }, "bad")).status, 403);
  });

  it("marks a refund, also when the message comes twice", async () => {
    const parent = await subscribed();
    const payment = await Payment.findOne({ familyId: parent.familyId });
    const event = {
      event_type: "PAYMENT.CAPTURE.REFUNDED",
      resource: { custom_id: String(payment._id), amount: { value: "19.00" } },
    };
    assert.equal((await message(event)).status, 200);
    assert.equal((await message(event)).status, 200);
    const [shown] = (await call(parent, "/payments")).json.payments;
    assert.equal(shown.status, "refunded");
    assert.equal(shown.refundedCents, 1900);
  });

  it("settles a payment that was still waiting, once", async () => {
    const parent = await registerParent();
    await addAccount(parent);
    paypal.next = ["lost"];
    const { json } = await change(parent, PLAN);
    const event = {
      event_type: "PAYMENT.CAPTURE.COMPLETED",
      resource: { id: "C-9", custom_id: json.payment.id },
    };
    assert.equal((await message(event)).status, 200);
    const before = await view(parent);
    assert.equal(before.status, "active");
    assert.equal((await message(event)).status, 200);
    assert.deepEqual(await view(parent), before);
  });

  it("forgets an account the parent removed at PayPal", async () => {
    const parent = await subscribed();
    await message({
      event_type: "VAULT.PAYMENT-TOKEN.DELETED",
      resource: { id: paypal.lastVault },
    });
    assert.deepEqual((await call(parent)).json.methods, []);
  });
});

describe("a family's own data", () => {
  it("is in the export, without PayPal's keys, and is gone after a deletion", async () => {
    const parent = await subscribed();
    const file = (await api("/families/me/export", { token: parent.token })).json;
    assert.equal(file.payments.length, 1);
    assert.equal(file.billing.subscription.plan.key, "family");
    assert.ok(!JSON.stringify(file).includes("VAULT"));

    const gone = await api("/families/me", {
      method: "DELETE",
      token: parent.token,
      body: { password: "Password123!" },
    });
    assert.equal(gone.status, 200);
    assert.deepEqual(paypal.removed, [paypal.lastVault]);
    assert.equal(await BillingAccount.countDocuments({ familyId: parent.familyId }), 0);
    const kept = await Payment.findById(file.payments[0]._id).lean();
    assert.equal(kept.amountCents, 1900);
    assert.equal(kept.familyId, undefined);
    assert.equal(kept.paidWith, undefined);
  });
});
