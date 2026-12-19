// One payment from start to end: saved first, then asked from PayPal, then applied to the plan. Each
// step can be done again safely, because the server or the network can stop between any two of them.
import Payment, { nextReceiptNumber } from "../Models/Payment.js";
import config from "../config/env.js";
import AppError from "../utils/AppError.js";
import { tellPaid } from "./billingNotices.js";
import { PayPalUnclear } from "./paypalClient.js";
import { CURRENCY } from "./plans.js";

// PayPal remembers a request's id for some hours. After this, asking again could take the money
// twice, so a payment with no answer is closed instead. If PayPal later says it was paid after all,
// its message settles it (onPayPalEvent.js).
const REPLAY_MS = 3 * 60 * 60 * 1000;

const HIDDEN = "+orderId +captureId";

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

const descriptionOf = (plan) => `Tibyan Kids: ${plan.key}, ${plan.cycle}`;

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
    account.subscription = { ...payment.change.toObject() };
    await account.save();
  }
  payment.appliedAt = new Date();
  await payment.save();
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
    await applyPayment(account, payment);
    await tellPaid(account, payment);
    return;
  }
  if (outcome.status === "failed" && payment.status === "pending") {
    payment.status = "failed";
    payment.failure = outcome.reason ?? null;
  }
  await payment.save();
}

/** Asks PayPal how a payment ended, again if needed. It stays pending when there is still no answer. */
export async function confirmPayment(client, account, payment, now = new Date()) {
  let outcome;
  if (!payment.orderId && now - payment.createdAt > REPLAY_MS) {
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
 * @param quote from quote.js, with todayCents above 0
 */
export async function pay(client, account, { quote, requestKey, now = new Date() }) {
  const familyId = account.familyId;
  const before = await Payment.findOne({
    familyId,
    requestKey: { $eq: String(requestKey) },
  }).select(HIDDEN);
  if (before) return before;
  await assertNothingPending(familyId);

  const method = methodOf(account);
  if (!method) throw new AppError(409, "Add a payment method first", "no_method");

  const payment = await Payment.create({
    familyId,
    kind: quote.kind,
    requestKey,
    amountCents: quote.todayCents,
    currency: CURRENCY,
    mode: config.paypalMode,
    plan: quote.change.plan,
    change: quote.change,
    methodId: method._id,
    paidWith: method.provider === "paypal" ? `PayPal (${method.label})` : method.label,
    billedTo: account.details?.toObject() ?? null,
    createdAt: now,
  });
  return confirmPayment(client, account, payment, now);
}
