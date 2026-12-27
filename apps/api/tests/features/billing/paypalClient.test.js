import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createPayPalClient } from "../../../src/features/billing/services/paypalClient.js";
import {
  PayPalRefused,
  PayPalUnclear,
  hideEmail,
  outcomeOf,
  showCard,
} from "../../../src/features/billing/services/paypalAnswers.js";
import { paypalSettingProblems } from "../../../src/shared/settings/paypalRules.js";

const CHARGE = {
  paymentId: "a".repeat(24),
  vaultId: "vault-1",
  amountCents: 1900,
  currency: "USD",
  description: "Family",
};

/** A client whose answers are `answers`, in order, after the one for the access token. */
function clientWith(...answers) {
  const calls = [];
  const client = createPayPalClient({
    mode: "sandbox",
    clientId: "test-id",
    clientSecret: "test-secret",
    webhookId: "hook-1",
    fetch: async (url, options) => {
      if (url.endsWith("/v1/oauth2/token")) {
        return Response.json({ access_token: "test-token", expires_in: 3600 });
      }
      calls.push({ url, ...options });
      const next = answers.shift();
      if (next instanceof Error) throw next;
      return Response.json(next.body ?? {}, { status: next.status ?? 200 });
    },
  });
  return { client, calls };
}

const order = (status) => ({
  id: "O-1",
  status: "COMPLETED",
  purchase_units: [{ payments: { captures: [{ id: "C-1", status }] } }],
});

describe("the PayPal client", () => {
  it("charges the saved account once for one payment", async () => {
    const { client, calls } = clientWith({ status: 201, body: order("COMPLETED") });
    assert.deepEqual(await client.charge(CHARGE), {
      status: "paid",
      orderId: "O-1",
      captureId: "C-1",
    });
    assert.equal(calls[0].url, "https://api-m.sandbox.paypal.com/v2/checkout/orders");
    assert.equal(calls[0].headers["paypal-request-id"], CHARGE.paymentId);
    const body = JSON.parse(calls[0].body);
    assert.equal(body.purchase_units[0].amount.value, "19.00");
    assert.equal(body.purchase_units[0].custom_id, CHARGE.paymentId);
    assert.equal(body.payment_source.paypal.vault_id, "vault-1");
  });

  it("charges a card, and says whether the parent is there", async () => {
    const source = async (renewal) => {
      const { client, calls } = clientWith({ status: 201, body: order("COMPLETED") });
      await client.charge({ ...CHARGE, provider: "card", renewal });
      return JSON.parse(calls[0].body).payment_source;
    };
    assert.deepEqual(await source(false), {
      card: {
        vault_id: "vault-1",
        stored_credential: { payment_type: "RECURRING", payment_initiator: "CUSTOMER" },
      },
    });
    assert.deepEqual((await source(true)).card.stored_credential, {
      payment_type: "RECURRING",
      payment_initiator: "MERCHANT",
      usage: "SUBSEQUENT",
    });
  });

  it("saves a card by its brand, last digits and last month only", async () => {
    const card = { name: "Sara Test", brand: "VISA", last_digits: "1234", expiry: "2030-12" };
    const { client } = clientWith({ body: { id: "T-1", payment_source: { card } } });
    assert.deepEqual(await client.finishSetup("S-1"), {
      vaultId: "T-1",
      provider: "card",
      label: "Visa •••• 1234",
      brand: "VISA",
      expiry: "2030-12",
    });
    assert.equal(showCard({ brand: "ELO", last_digits: "99" }).label, "Card •••• 99");
  });

  it("forgets a card whose owner the bank did not confirm", async () => {
    const result = (authentication_status) => ({
      three_d_secure: { enrollment_status: "Y", authentication_status },
    });
    const saved = (status) => ({
      body: {
        id: "T-1",
        payment_source: { card: { brand: "VISA", authentication_result: result(status) } },
      },
    });
    const { client, calls } = clientWith(saved("N"), {});
    await assert.rejects(client.finishSetup("S-1"), PayPalRefused);
    assert.equal(calls[1].method, "DELETE");
    assert.equal((await clientWith(saved("Y")).client.finishSetup("S-1")).vaultId, "T-1");
  });

  it("says why a payment was refused", async () => {
    const { client } = clientWith({
      status: 422,
      body: { name: "UNPROCESSABLE_ENTITY", details: [{ issue: "INSTRUMENT_DECLINED" }] },
    });
    assert.deepEqual(await client.charge(CHARGE), {
      status: "failed",
      reason: "INSTRUMENT_DECLINED",
    });
  });

  it("never calls a lost answer a failure", async () => {
    for (const answer of [new Error("socket hang up"), { status: 503 }, { status: 409 }]) {
      const { client } = clientWith(answer);
      await assert.rejects(client.charge(CHARGE), PayPalUnclear);
    }
  });

  it("reads the end of a payment from its order", () => {
    assert.equal(outcomeOf(order("PENDING")).status, "pending");
    assert.equal(outcomeOf(order("DECLINED")).status, "failed");
    assert.equal(outcomeOf({ id: "O-1", status: "PAYER_ACTION_REQUIRED" }).status, "failed");
  });

  it("gives PayPal's message back exactly as it came, to check its signature", async () => {
    const { client, calls } = clientWith({ body: { verification_status: "SUCCESS" } });
    const raw = '{"id":"WH-1",  "amount":1.10}';
    const headers = {
      "paypal-auth-algo": "a",
      "paypal-cert-url": "b",
      "paypal-transmission-id": "c",
      "paypal-transmission-sig": "d",
      "paypal-transmission-time": "e",
    };
    assert.equal(await client.isFromPayPal(headers, raw), true);
    assert.ok(calls[0].body.endsWith(`"webhook_event":${raw}}`));
    assert.equal(JSON.parse(calls[0].body).webhook_id, "hook-1");
    assert.equal(await client.isFromPayPal({}, raw), false);
  });

  it("shortens the account's email", () => {
    assert.equal(hideEmail("sara.test@example.com"), "sa•••@example.com");
    assert.equal(hideEmail("ab@example.com"), "a•••@example.com");
    assert.equal(hideEmail(undefined), "PayPal");
  });
});

describe("the PayPal settings", () => {
  const keys = { PAYPAL_CLIENT_ID: "a", PAYPAL_CLIENT_SECRET: "b", PAYPAL_WEBHOOK_ID: "c" };
  const wrong = (NODE_ENV, PAYPAL_MODE, values = {}) =>
    paypalSettingProblems({ NODE_ENV, PAYPAL_MODE, ...values }).map(({ setting }) => setting);

  it("keeps pretend money out of production, and real money off a laptop", () => {
    assert.deepEqual(wrong("production", "mock"), ["PAYPAL_MODE"]);
    assert.deepEqual(wrong("production", "sandbox", keys), ["PAYPAL_MODE"]);
    assert.deepEqual(wrong("development", "live", keys), ["PAYPAL_MODE"]);
    assert.deepEqual(wrong("staging", "mock"), ["PAYPAL_MODE"]);
    assert.deepEqual(wrong("staging", "live", keys), []);
    assert.equal(wrong("staging", "live").length, 3);
    assert.deepEqual(wrong("production", "live", keys), []);
    assert.deepEqual(wrong("production", "off"), []);
    assert.deepEqual(wrong("development", "mock"), []);
  });

  it("asks for the keys when PayPal is on", () => {
    assert.deepEqual(wrong("development", "sandbox"), ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET"]);
    assert.equal(wrong("staging", "sandbox").length, 3);
  });
});
