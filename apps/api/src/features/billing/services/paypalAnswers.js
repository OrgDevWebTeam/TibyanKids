/** PayPal gave no clear answer: the money may or may not have been taken. */
export class PayPalUnclear extends Error {}

/** PayPal said no to something that is not a charge. */
export class PayPalRefused extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** Cents as PayPal writes money: "12.50". */
export const toValue = (cents) => (cents / 100).toFixed(2);

/** PayPal's money as cents. */
export const toCents = (value) => Math.round(Number(value) * 100);

/** "sa•••@example.com": enough for the parent to know the account. */
export function hideEmail(email) {
  const [name, host] = String(email ?? "").split("@");
  if (!name || !host) return "PayPal";
  return `${name.slice(0, name.length > 2 ? 2 : 1)}•••@${host}`.slice(0, 120);
}

// PayPal's names for the cards, as a parent knows them. Another brand is just "Card".
const BRANDS = {
  VISA: "Visa",
  MASTERCARD: "Mastercard",
  AMEX: "American Express",
  DISCOVER: "Discover",
};

/** What we keep of a card: "Visa •••• 1234", its brand and when it ends. */
export function showCard({ brand, last_digits: digits, expiry } = {}) {
  const known = Object.hasOwn(BRANDS, brand ?? "") ? brand : null;
  const last = /^\d{2,4}$/.test(digits ?? "") ? digits : null;
  return {
    provider: "card",
    label: [known ? BRANDS[known] : "Card", last && `•••• ${last}`].filter(Boolean).join(" "),
    brand: known,
    expiry: /^\d{4}-(0[1-9]|1[0-2])$/.test(expiry ?? "") ? expiry : null,
  };
}

/** The bank asked the card's owner to prove who they are (3-D Secure), and they did not. */
export function notProven(card) {
  const check = card.authentication_result?.three_d_secure;
  const asked = check?.enrollment_status === "Y";
  return (
    card.verification_status === "FAILED" ||
    (asked && !["Y", "A"].includes(check.authentication_status))
  );
}

// PayPal's own word for the reason, such as "INSTRUMENT_DECLINED"
export const reasonIn = (body) =>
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

/** What a refund says: done, still waiting (such as for a bank), or failed. */
export function refundOf(refund) {
  const total = toCents(refund?.seller_payable_breakdown?.total_refunded_amount?.value);
  return {
    status: { COMPLETED: "done", PENDING: "waiting" }[refund?.status] ?? "failed",
    refundId: refund?.id,
    totalCents: Number.isFinite(total) ? total : null,
    reason: `REFUND_${refund?.status}`,
  };
}
