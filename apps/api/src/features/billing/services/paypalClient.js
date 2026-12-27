// The only place that talks to PayPal. The family saves its PayPal account or card once (PayPal's vault) and
// we charge it for each period (Orders v2), so the app decides the dates, the amounts and the changes
// of plan. A card number or a PayPal password never reaches this server: the parent types them at PayPal,
// or in PayPal's own fields on our page.
//
// An error here never repeats an address, a key or a whole answer: callers write its message to the log.
import { randomUUID } from "node:crypto";
import {
  PayPalUnclear,
  PayPalRefused,
  toValue,
  hideEmail,
  showCard,
  notProven,
  reasonIn,
  outcomeOf,
  refundOf,
} from "./paypalAnswers.js";
import { createMockClient } from "./paypalMock.js";

const HOSTS = {
  sandbox: "https://api-m.sandbox.paypal.com",
  live: "https://api-m.paypal.com",
};

const TIMEOUT_MS = 20_000;

// What onPayPalEvent.js understands
const EVENTS = [
  "PAYMENT.CAPTURE.COMPLETED",
  "PAYMENT.CAPTURE.DENIED",
  "PAYMENT.CAPTURE.DECLINED",
  "PAYMENT.CAPTURE.REFUNDED",
  "PAYMENT.CAPTURE.REVERSED",
  "VAULT.PAYMENT-TOKEN.DELETED",
];

const LOCALES = { en: "en-US", ar: "ar-EG" };

/** What PayPal needs to charge a saved card or account. A bank treats our own renewals differently. */
function savedMethod({ provider, vaultId, renewal }) {
  if (provider === "card") {
    const initiator = renewal
      ? { payment_initiator: "MERCHANT", usage: "SUBSEQUENT" }
      : { payment_initiator: "CUSTOMER" };
    return {
      card: {
        vault_id: vaultId,
        stored_credential: { payment_type: "RECURRING", ...initiator },
      },
    };
  }
  return {
    paypal: {
      vault_id: vaultId,
      stored_credential: {
        payment_initiator: "MERCHANT",
        usage: "SUBSEQUENT",
        usage_pattern: "SUBSCRIPTION_PREPAID",
      },
    },
  };
}

/** The request that starts saving a PayPal account. */
function accountSetup({ returnUrl, cancelUrl, language }) {
  return {
    payment_source: {
      paypal: {
        description: "Tibyan Kids",
        usage_type: "MERCHANT",
        usage_pattern: "SUBSCRIPTION_PREPAID",
        experience_context: {
          return_url: returnUrl,
          cancel_url: cancelUrl,
          brand_name: "Tibyan Kids",
          locale: LOCALES[language],
          shipping_preference: "NO_SHIPPING",
        },
      },
    },
  };
}

/** Everything the app asks PayPal for, with one account's keys. */
export function createPayPalClient({
  mode,
  clientId,
  clientSecret,
  webhookId,
  fetch: fetchFn = fetch,
}) {
  const host = HOSTS[mode];
  let token = null;

  async function accessToken() {
    if (token && token.until > Date.now()) return token.value;
    const res = await fetchFn(`${host}/v1/oauth2/token`, {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new PayPalRefused(`PayPal refused our keys: ${res.status}`, res.status);
    const body = await res.json();
    token = { value: body.access_token, until: Date.now() + (body.expires_in - 60) * 1000 };
    return token.value;
  }

  /** @returns {{ status: number, body: object }} Throws PayPalUnclear when there is no clear answer. */
  async function call(method, path, { body, rawBody, requestId } = {}) {
    const bearer = await accessToken();
    let res;
    try {
      res = await fetchFn(`${host}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${bearer}`,
          "content-type": "application/json",
          prefer: "return=representation",
          ...(requestId ? { "paypal-request-id": requestId } : {}),
        },
        body: rawBody ?? (body && JSON.stringify(body)),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new PayPalUnclear("PayPal could not be reached or took too long");
    }
    if (res.status >= 500 || res.status === 429) {
      throw new PayPalUnclear(`PayPal had a problem: ${res.status}`);
    }
    if (res.status === 401) token = null;
    return { status: res.status, body: await res.json().catch(() => null) };
  }

  const good = ({ status }) => status >= 200 && status < 300;

  async function must(method, path, options) {
    const answer = await call(method, path, options);
    if (!good(answer)) {
      throw new PayPalRefused(
        `PayPal refused ${method}: ${answer.status}, ${reasonIn(answer.body)}`,
        answer.status,
      );
    }
    return answer.body;
  }

  return {
    /** Throws PayPalRefused when PayPal does not know our keys. */
    async checkKeys() {
      try {
        await accessToken();
      } catch (error) {
        if (error instanceof PayPalRefused && error.status < 500 && error.status !== 429)
          throw error;
        throw new PayPalUnclear("PayPal could not check our keys");
      }
    },

    /** Asks PayPal to send its messages to `url`, once, and gives back the webhook's id. */
    async connectWebhook(url) {
      const path = "/v1/notifications/webhooks";
      const event_types = EVENTS.map((name) => ({ name }));
      const { webhooks = [] } = await must("GET", path);
      const found = webhooks.find((webhook) => webhook.url === url);
      if (!found) return (await must("POST", path, { body: { url, event_types } })).id;
      const sent = new Set(found.event_types?.map(({ name }) => name));
      if (!sent.has("*") && EVENTS.some((name) => !sent.has(name)))
        await must("PATCH", `${path}/${encodeURIComponent(found.id)}`, {
          body: [{ op: "replace", path: "/event_types", value: event_types }],
        });
      return found.id;
    },

    /** Starts saving a PayPal account. The parent approves it at `approveUrl`, on PayPal's own page. */
    async startSetup(pages) {
      const body = await must("POST", "/v3/vault/setup-tokens", {
        requestId: randomUUID(),
        body: accountSetup(pages),
      });
      const approveUrl = body.links?.find((link) => link.rel === "approve")?.href;
      if (!approveUrl) throw new PayPalRefused("PayPal sent no page to approve on", 502);
      return { id: body.id, approveUrl };
    },

    /**
     * Starts saving a card. PayPal's fields on our page put the card into this setup themselves, and
     * ask the bank for a check where the law wants one.
     */
    async startCardSetup({ returnUrl, cancelUrl }) {
      const body = await must("POST", "/v3/vault/setup-tokens", {
        requestId: randomUUID(),
        body: {
          payment_source: {
            card: {
              verification_method: "SCA_WHEN_REQUIRED",
              experience_context: { return_url: returnUrl, cancel_url: cancelUrl },
            },
          },
        },
      });
      return { id: body.id };
    },

    /** After the approval: the key we charge with, and what the parent knows the account or card by. */
    async finishSetup(setupId) {
      const body = await must("POST", "/v3/vault/payment-tokens", {
        requestId: setupId,
        body: { payment_source: { token: { id: setupId, type: "SETUP_TOKEN" } } },
      });
      const { card, paypal } = body.payment_source ?? {};
      if (!card)
        return { provider: "paypal", vaultId: body.id, label: hideEmail(paypal?.email_address) };
      if (notProven(card)) {
        await this.removeMethod(body.id);
        throw new PayPalRefused("The card's owner was not confirmed", 422);
      }
      return { vaultId: body.id, ...showCard(card) };
    },

    /**
     * Takes one payment. The same `paymentId` is the same payment: PayPal takes the money once.
     * `renewal`: our job takes it, with no parent there. A bank treats the two differently for a card.
     * @returns {{ status: "paid"|"failed"|"pending", orderId?, captureId?, reason? }}
     */
    async charge({ paymentId, vaultId, provider, renewal, amountCents, currency, description }) {
      const answer = await call("POST", "/v2/checkout/orders", {
        requestId: paymentId,
        body: {
          intent: "CAPTURE",
          purchase_units: [
            {
              // Comes back in PayPal's messages, so each one finds its payment
              custom_id: paymentId,
              description,
              amount: { currency_code: currency, value: toValue(amountCents) },
            },
          ],
          payment_source: savedMethod({ provider, vaultId, renewal }),
        },
      });
      if (good(answer)) return outcomeOf(answer.body);
      const reason = reasonIn(answer.body);
      // The first request with this id is still being worked on
      if (answer.status === 409 || reason === "PREVIOUS_REQUEST_IN_PROGRESS") {
        throw new PayPalUnclear("PayPal is still working on this payment");
      }
      return { status: "failed", reason };
    },

    async readOrder(orderId) {
      return outcomeOf(await must("GET", `/v2/checkout/orders/${encodeURIComponent(orderId)}`));
    },

    /**
     * Gives back all or a part of a payment, to the card or account it came from. The same `key` is the
     * same refund. @returns {{ status: "done"|"waiting"|"failed", refundId?, totalCents?, reason? }}
     */
    async refund({ captureId, key, amountCents, currency }) {
      const answer = await call(
        "POST",
        `/v2/payments/captures/${encodeURIComponent(captureId)}/refund`,
        {
          requestId: key,
          body: { amount: { currency_code: currency, value: toValue(amountCents) } },
        },
      );
      if (good(answer)) return refundOf(answer.body);
      const reason = reasonIn(answer.body);
      if (answer.status === 409 || reason === "PREVIOUS_REQUEST_IN_PROGRESS") {
        throw new PayPalUnclear("PayPal is still working on this refund");
      }
      return { status: "failed", reason };
    },

    async readRefund(refundId) {
      return refundOf(await must("GET", `/v2/payments/refunds/${encodeURIComponent(refundId)}`));
    },

    /** Whether nothing of a payment was given back yet. */
    async isUntouched(captureId) {
      const path = `/v2/payments/captures/${encodeURIComponent(captureId)}`;
      return (await must("GET", path)).status === "COMPLETED";
    },

    /** Forgets a saved account. One that is already gone is fine. */
    async removeMethod(vaultId) {
      const answer = await call(
        "DELETE",
        `/v3/vault/payment-tokens/${encodeURIComponent(vaultId)}`,
      );
      if (!good(answer) && answer.status !== 404) {
        throw new PayPalRefused(
          `PayPal refused DELETE: ${answer.status}, ${reasonIn(answer.body)}`,
          answer.status,
        );
      }
    },

    /** Whether a message to our webhook really comes from PayPal. `raw` is its body as it arrived. */
    async isFromPayPal(headers, raw) {
      const fields = {
        auth_algo: headers["paypal-auth-algo"],
        cert_url: headers["paypal-cert-url"],
        transmission_id: headers["paypal-transmission-id"],
        transmission_sig: headers["paypal-transmission-sig"],
        transmission_time: headers["paypal-transmission-time"],
        webhook_id: webhookId,
      };
      if (Object.values(fields).some((value) => !value)) return false;
      // The signature covers the exact text, so the event goes back as it came, not parsed again
      const rawBody = `${JSON.stringify(fields).slice(0, -1)},"webhook_event":${raw}}`;
      const body = await must("POST", "/v1/notifications/verify-webhook-signature", { rawBody });
      return body.verification_status === "SUCCESS";
    },
  };
}

/** The client the settings ask for, or null when payments are off. */
export function paypalClientFrom({ mode, ...keys }) {
  if (mode === "off") return null;
  return mode === "mock" ? createMockClient() : createPayPalClient({ mode, ...keys });
}
