// One payment from start to end: saved first, then asked from PayPal, then applied to the plan. Each
// step can be done again safely, because the server or the network can stop between any two of them.
import Payment, { nextReceiptNumber } from "../models/Payment.js";
import { paymentMode, sellerNow } from "./paymentAccount.js";
import AppError from "../../../shared/AppError.js";
import { noteAudit } from "../../../shared/security/audit.js";
import { tellPaid } from "./billingNotices.js";
import { giveBackCoupon, giveBackKept, holdCoupon, keepCoupon } from "./coupons.js";
import { PayPalUnclear } from "./paypalAnswers.js";
import { planLine } from "./accountTypes.js";
import Coupon from "../models/Coupon.js";
import Family from "../../accounts/models/Family.js";
import { plainName } from "./plans.js";
import { CURRENCY } from "./planLines.js";

// PayPal remembers a request's id for some hours. After this, asking again could take the money
// twice, so a payment with no answer is closed instead. If PayPal later says it was paid after all,
// its message settles it (onPayPalEvent.js).
const REPLAY_MS = 3 * 60 * 60 * 1000;

const HIDDEN = "+orderId +captureId";

/**
 * How a saved method is shown. Test accounts from before can still have a pretend wallet: that is
 * the card inside it, "Name (Visa •••• 1111)".
 */
export function shownMethod({ provider, label }) {
  if (["paypal", "card"].includes(provider)) return { provider, label };
  return { provider: "card", label: /\((.+)\)$/.exec(label)?.[1] ?? label };
}

export const methodOf = (account, id = account.defaultMethodId) =>
  account.methods.find((method) => id && method._id.equals(id));

/** A payment whose end is not known yet stops every other change of the plan. */
export const findPending = (familyId) =>
  Payment.findOne({ familyId, status: "pending" }).select(HIDDEN);

export async function assertNothingPending(familyId) {
  if (await findPending(familyId)) {
    throw new AppError(409, "A payment is still being confirmed", "payment_pending");
  }
}

const descriptionOf = (plan) => `Tibyan Kids: ${plainName(plan.key)}, ${plan.cycle}`;

async function askPayPal(client, account, payment) {
  // Already at PayPal, such as a bank transfer that takes a day: only look
  if (payment.orderId) return client.readOrder(payment.orderId);
  const method = methodOf(account, payment.methodId);
  if (!method) return { status: "failed", reason: "METHOD_REMOVED" };
  return client.charge({
    paymentId: String(payment._id),
    vaultId: method.vaultId,
    provider: method.provider,
    renewal: payment.kind === "renewal",
    amountCents: payment.amountCents,
    currency: payment.currency,
    description: descriptionOf(payment.plan),
  });
}

/** Gives the family what it paid for. Doing it twice changes nothing. */
export async function applyPayment(account, payment) {
  if (payment.appliedAt) return;
  // Paid long after we gave up on it, and the family has paid for something else since
  const newer = await Payment.exists({
    familyId: payment.familyId,
    createdAt: { $gt: payment.createdAt },
    status: "paid",
  });
  if (newer) {
    console.error(`Payment ${payment._id} was paid late and is not used: refund it`);
  } else {
    const before = account.subscription;
    account.subscription = { ...payment.change.toObject() };
    await account.save();
    await giveBackKept(before, payment.familyId, payment.coupon?.code);
  }
  payment.appliedAt = new Date();
  await payment.save();
}

// The payments a parent makes with a coupon. That of any other was counted when it was typed
const TYPED_NOW = ["start", "upgrade", "switch"];

/** A coupon's place is kept while the payment is open. */
async function settleCoupon({ kind, coupon, familyId, status }) {
  if (!TYPED_NOW.includes(kind) || !coupon) return;
  try {
    if (status === "paid") await keepCoupon(coupon.code, familyId);
    if (status === "failed") await giveBackCoupon(coupon.code, familyId);
  } catch (error) {
    // Counting a coupon never stops a family from getting what it paid for
    console.error("Could not count coupon %s: %s", coupon.code, error.message);
  }
}

// The platform took it, or tried to: a renewal has nobody behind it, and what the parent pressed has its
// own event. The money has moved already, so the log never stops it.
const noted = (payment, action, result) =>
  noteAudit({
    action,
    result,
    target: { type: "Payment", id: payment._id },
    meta: { field: payment.kind, newValue: planLine(payment.plan) },
  });

/**
 * A coupon made this payment smaller. Written once the payment went through, so a code that was only
 * typed or whose payment failed is not "used". The parent typed it, also when the platform renews.
 */
async function noteCoupon({ coupon, familyId, plan, currency }) {
  if (!coupon) return;
  try {
    const [used, family] = await Promise.all([
      Coupon.findOne({ code: { $eq: coupon.code } })
        .select("_id")
        .lean(),
      Family.findById(familyId).select("parentId").lean(),
    ]);
    await noteAudit({
      actor: family && { _id: family.parentId, role: "parent" },
      action: "coupon.used",
      target: { type: "Coupon", id: used?._id },
      meta: {
        field: coupon.code,
        newValue: `${coupon.percent}% off, -${(coupon.offCents / 100).toFixed(2)} ${currency}, ${planLine(plan)}`,
      },
    });
  } catch (error) {
    // The money has moved already
    console.error("Could not write down coupon %s: %s", coupon.code, error.message);
  }
}

/** Saves what PayPal said about a payment. `account` is locked by the caller. */
export async function settle(account, payment, outcome, now = new Date()) {
  if (outcome.orderId) payment.orderId = outcome.orderId;
  if (outcome.captureId) payment.captureId = outcome.captureId;

  if (outcome.status === "paid" && (payment.status === "pending" || payment.status === "failed")) {
    payment.receiptNumber ??= await nextReceiptNumber(now);
    payment.status = "paid";
    payment.failure = null;
    payment.paidAt = now;
    await payment.save();
    await settleCoupon(payment);
    await applyPayment(account, payment);
    await noted(payment, "billing.payment_received", "success");
    await noteCoupon(payment);
    await tellPaid(account, payment);
    return;
  }
  if (outcome.status === "failed" && payment.status === "pending") {
    payment.status = "failed";
    payment.failure = outcome.reason ?? null;
    await payment.save();
    await noted(payment, "billing.payment_failed", "failure");
    return settleCoupon(payment);
  }
  await payment.save();
}

/** Asks PayPal how a payment ended, again if needed. It stays pending when there is still no answer. */
export async function confirmPayment(client, account, payment, now = new Date()) {
  let outcome;
  if (payment.amountCents === 0) {
    // A coupon covers all of it, and PayPal takes no payment of 0
    outcome = { status: "paid" };
  } else if (!payment.orderId && now - payment.createdAt > REPLAY_MS) {
    console.error(`Payment ${payment._id} got no answer from PayPal: check it by hand`);
    outcome = { status: "failed", reason: "NO_ANSWER" };
  } else {
    try {
      outcome = await askPayPal(client, account, payment);
    } catch (error) {
      if (!(error instanceof PayPalUnclear)) {
        // Our keys or our request are wrong: PayPal took nothing
        console.error("PayPal refused a payment:", error.message);
        if (payment.orderId) return payment;
        outcome = { status: "failed", reason: "REFUSED" };
      } else {
        console.error("A payment has no answer yet:", error.message);
        return payment;
      }
    }
  }
  await settle(account, payment, outcome, now);
  return payment;
}

/**
 * Takes one payment and applies it. `requestKey` is one press of the button: the same key gives the
 * same payment back, and never takes the money twice.
 * @param quote from quote.js. todayCents is only 0 when a coupon covers all of it
 */
export async function pay(client, account, { quote, requestKey, now = new Date() }) {
  const familyId = account.familyId;
  const before = await Payment.findOne({
    familyId,
    requestKey: { $eq: String(requestKey) },
  }).select(HIDDEN);
  if (before) return before;
  await assertNothingPending(familyId);

  const method = quote.todayCents > 0 ? methodOf(account) : null;
  if (quote.todayCents > 0 && !method)
    throw new AppError(409, "Add a payment method first", "no_method");

  if (TYPED_NOW.includes(quote.kind) && quote.coupon) await holdCoupon(quote.coupon.code, familyId);
  const payment = await Payment.create({
    familyId,
    kind: quote.kind,
    requestKey,
    amountCents: quote.todayCents,
    currency: CURRENCY,
    mode: paymentMode(),
    plan: quote.change.plan,
    change: quote.change,
    ...(quote.coupon ? { coupon: quote.coupon } : {}),
    methodId: method?._id ?? null,
    paidWith:
      method?.provider === "paypal"
        ? `PayPal (${method.label})`
        : ((method && shownMethod(method).label) ?? null),
    billedTo: account.details?.toObject() ?? null,
    seller: sellerNow(),
    createdAt: now,
  });
  return confirmPayment(client, account, payment, now);
}
