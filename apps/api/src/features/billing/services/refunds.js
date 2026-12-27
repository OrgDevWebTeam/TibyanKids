// Giving money back: asked by a platform admin here, or made on PayPal's site and told to us by its
// message (onPayPalEvent.js). Both end in recordRefund, and each refund is counted once.
import { randomUUID } from "node:crypto";
import Payment from "../models/Payment.js";
import AppError from "../../../shared/AppError.js";
import { tellRefunded } from "./billingNotices.js";
import { paymentMode } from "./paymentAccount.js";
import { PayPalRefused } from "./paypalAnswers.js";

// After this we do not count on PayPal still knowing the key of a refund with no answer
const REPLAY_MS = 3 * 60 * 60 * 1000;

/** What an admin can still give back here. Only the account that took the money can return it. */
export const refundableCents = ({ status, mode, captureId, amountCents, refundedCents }) =>
  status === "paid" && captureId && mode === paymentMode() && mode !== "off"
    ? amountCents - (refundedCents ?? 0)
    : 0;

/**
 * Notes that `totalCents` of a payment is refunded in all. Compares with the stored total in the same
 * write as the history entry, so a repeated message changes nothing.
 * @returns whether this call counted it
 */
export async function recordRefund(payment, totalCents, { at = new Date(), tell = true } = {}) {
  const next = Math.min(payment.amountCents, totalCents);
  if (!(next > 0)) return false;
  const before = await Payment.findOneAndUpdate(
    { _id: payment._id, $or: [{ refundedCents: { $lt: next } }, { refundedCents: null }] },
    [
      {
        $set: {
          refundedCents: next,
          ...(next === payment.amountCents ? { status: "refunded" } : {}),
          refunds: {
            $concatArrays: [
              { $ifNull: ["$refunds", []] },
              [{ amountCents: { $subtract: [next, { $ifNull: ["$refundedCents", 0] }] }, at }],
            ],
          },
          // The refund an admin was waiting for is in this total
          refundTry: {
            $cond: [{ $gte: [next, "$refundTry.totalCents"] }, "$$REMOVE", "$refundTry"],
          },
        },
      },
    ],
    { updatePipeline: true, returnDocument: "before" },
  ).lean();
  if (before && tell) await tellRefunded(before, next - (before.refundedCents ?? 0), next);
  return Boolean(before);
}

const refuse = (status, message, code) => new AppError(status, message, code);
const REASONS = {
  REFUND_TIME_LIMIT_EXCEEDED: "refund_too_late",
  REFUND_FAILED_INSUFFICIENT_FUNDS: "refund_no_funds",
};
const forget = (_id, key) =>
  Payment.updateOne({ _id, "refundTry.key": key }, { $unset: { refundTry: 1 } });

/** Keeps the refund before PayPal is asked. One that has no end yet is the only one that can go on. */
async function claim(client, payment, amountCents) {
  const { _id, captureId, refundTry: open } = payment;
  const refundedCents = payment.refundedCents ?? 0;
  if (open) {
    if (open.amountCents !== amountCents)
      throw refuse(409, "Another refund of this payment is not finished", "refund_waiting");
    if (open.refundId || Date.now() - open.at < REPLAY_MS) return open;
    // PayPal may have forgotten the key, so asking again could give the money back twice
    if (refundedCents || !(await client.isUntouched(captureId)))
      throw refuse(409, "Check this refund on PayPal's site", "refund_check");
    await forget(_id, open.key);
  }
  const refundTry = {
    key: randomUUID(),
    amountCents,
    totalCents: refundedCents + amountCents,
    at: new Date(),
  };
  const { modifiedCount } = await Payment.updateOne(
    {
      _id,
      status: "paid",
      refundTry: null,
      refundedCents: refundedCents || { $in: [0, null] },
    },
    { $set: { refundTry } },
    { runValidators: true },
  );
  if (!modifiedCount) throw refuse(409, "This payment has just changed", "stale");
  return refundTry;
}

/**
 * Refunds `amountCents`. `refundedCents` is what the admin saw as refunded before.
 * @returns {{ status: "done"|"waiting", payment }} Throws when nothing was given back, or nobody knows.
 */
export async function refundPayment(client, { id, amountCents, refundedCents }) {
  const payment = await Payment.findById(id).select("+captureId").lean();
  if (!payment) throw refuse(404, "Payment not found");
  if ((payment.refundedCents ?? 0) !== refundedCents)
    throw refuse(409, "This payment has just changed", "stale");
  const left = client ? refundableCents(payment) : 0;
  if (!left) throw refuse(409, "This payment cannot be refunded here", "not_refundable");
  if (amountCents > left) throw refuse(400, "More than what is left of it", "too_much");

  let attempt;
  let outcome;
  try {
    attempt = await claim(client, payment, amountCents);
    outcome = attempt.refundId
      ? await client.readRefund(attempt.refundId)
      : await client.refund({
          captureId: payment.captureId,
          key: attempt.key,
          amountCents,
          currency: payment.currency,
        });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error("Refund of payment %s: %s", payment._id, error.message);
    // PayPal did not take our keys: nothing was given back
    if (error instanceof PayPalRefused && attempt && !attempt.refundId) {
      await forget(id, attempt.key);
      throw refuse(409, "PayPal refused the refund", "refund_refused");
    }
    throw refuse(502, "PayPal has not answered yet", "refund_unclear");
  }

  if (outcome.status === "failed") {
    console.error("Refund of payment %s failed: %s", payment._id, outcome.reason);
    await forget(id, attempt.key);
    throw refuse(409, "PayPal refused the refund", REASONS[outcome.reason] ?? "refund_refused");
  }
  if (outcome.status === "waiting") {
    await Payment.updateOne(
      { _id: payment._id, "refundTry.key": attempt.key },
      { $set: { "refundTry.refundId": outcome.refundId } },
    );
  } else {
    await recordRefund(payment, Math.max(outcome.totalCents ?? 0, attempt.totalCents));
    await forget(id, attempt.key);
  }
  return { status: outcome.status, payment };
}
