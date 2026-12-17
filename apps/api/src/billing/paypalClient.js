// The only place that talks to PayPal. The family saves its PayPal account once (PayPal's vault) and
// we charge it for each period (Orders v2), so the app decides the dates, the amounts and the changes
// of plan. A card number or a PayPal password never reaches this server: the parent types them at PayPal.
//
// An error here never repeats an address, a key or a whole answer: callers write its message to the log.
import { randomUUID } from "node:crypto";

const HOSTS = {
  sandbox: "https://api-m.sandbox.paypal.com",
  live: "https://api-m.paypal.com",
};
const TIMEOUT_MS = 20_000;
const LOCALES = { en: "en-US", ar: "ar-EG" };

/** PayPal gave no clear answer: the money may or may not have been taken. */
export class PayPalUnclear extends Error {}
/** PayPal said no to something that is not a charge. */
export class PayPalRefused extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export const toValue = (cents) => (cents / 100).toFixed(2);
export const toCents = (value) => Math.round(Number(value) * 100);

/** "sa•••@example.com": enough for the parent to know the account. */
export function hideEmail(email) {
  const [name, host] = String(email ?? "").split("@");
  if (!name || !host) return "PayPal";
  return `${name.slice(0, name.length > 2 ? 2 : 1)}•••@${host}`.slice(0, 120);
}

// PayPal's own word for the reason, such as "INSTRUMENT_DECLINED"
const reasonIn = (body) =>
  /^[A-Z_]{1,80}$/.exec(body?.details?.[0]?.issue ?? body?.name ?? "")?.[0] ?? "UNKNOWN";

/** What an order says about the money: paid, failed, or not known yet. */
export function outcomeOf(order) {
  const capture = order?.purchase_units?.[0]?.payments?.captures?.[0];
  const orderId = order?.id;
  if (capture?.status === "COMPLETED") return { status: "paid", orderId, captureId: capture.id };
  if (capture?.status === "DECLINED" || capture?.status === "FAILED") {
    return { status: "failed", orderId, reason: `CAPTURE_${capture.status}` };
  }
  if (capture?.status === "PENDING") return { status: "pending", orderId, captureId: capture.id };
  if (order?.status === "VOIDED") return { status: "failed", orderId, reason: "ORDER_VOIDED" };
  // The account's owner must approve again at PayPal: nothing was taken
  if (order?.status === "PAYER_ACTION_REQUIRED" || order?.status === "CREATED") {
    return { status: "failed", orderId, reason: "PAYER_ACTION_REQUIRED" };
  }
  return { status: "pending", orderId };
}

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
    /** Starts saving a PayPal account. The parent approves it at `approveUrl`, on PayPal's own page. */
    async startSetup({ returnUrl, cancelUrl, language }) {
      const body = await must("POST", "/v3/vault/setup-tokens", {
        requestId: randomUUID(),
        body: {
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
        },
      });
      const approveUrl = body.links?.find((link) => link.rel === "approve")?.href;
      if (!approveUrl) throw new PayPalRefused("PayPal sent no page to approve on", 502);
      return { id: body.id, approveUrl };
    },

    /** After the approval: the key we charge the account with, and the account's shortened email. */
    async finishSetup(setupId) {
      const body = await must("POST", "/v3/vault/payment-tokens", {
        requestId: setupId,
        body: { payment_source: { token: { id: setupId, type: "SETUP_TOKEN" } } },
      });
      return { vaultId: body.id, label: hideEmail(body.payment_source?.paypal?.email_address) };
    },

    /**
     * Takes one payment. The same `paymentId` is the same payment: PayPal takes the money once.
     * @returns {{ status: "paid"|"failed"|"pending", orderId?, captureId?, reason? }}
     */
    async charge({ paymentId, vaultId, amountCents, currency, description }) {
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
          payment_source: {
            paypal: {
              vault_id: vaultId,
              stored_credential: {
                payment_initiator: "MERCHANT",
                usage: "SUBSEQUENT",
                usage_pattern: "SUBSCRIPTION_PREPAID",
              },
            },
          },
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

/**
 * Development only (PAYPAL_MODE=mock): nobody leaves the app and no money moves. The approval comes
 * straight back, and every payment is accepted.
 */
export const createMockClient = () => ({
  startSetup: async ({ returnUrl }) => ({ id: `MOCK-${randomUUID()}`, approveUrl: returnUrl }),
  finishSetup: async (setupId) => ({ vaultId: `mock-${setupId}`, label: "pa•••@example.com" }),
  charge: async ({ paymentId }) => ({
    status: "paid",
    orderId: `MOCK-O-${paymentId}`,
    captureId: `MOCK-C-${paymentId}`,
  }),
  readOrder: async (orderId) => ({ status: "paid", orderId, captureId: orderId }),
  removeMethod: async () => {},
  isFromPayPal: async () => false,
});

/** The client the settings ask for, or null when payments are off. */
export function paypalClientFrom({ mode, ...keys }) {
  if (mode === "off") return null;
  return mode === "mock" ? createMockClient() : createPayPalClient({ mode, ...keys });
}
