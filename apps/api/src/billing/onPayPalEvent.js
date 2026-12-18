// What PayPal tells us on its own: a payment that ended later, a refund made from PayPal's site, or an
// account the parent removed there. Each message can come more than once, and in any order.
import BillingAccount from "../Models/BillingAccount.js";
import Payment from "../Models/Payment.js";
import AppError from "../utils/AppError.js";
import { withAccount } from "./billingLock.js";
import { settle } from "./payments.js";
import { toCents } from "./paypalClient.js";

const ID = /^[0-9a-f]{24}$/;

const findPayment = (resource) =>
  ID.test(resource?.custom_id ?? "")
    ? Payment.findOne({ _id: { $eq: String(resource.custom_id) } }).select("+orderId +captureId")
    : null;

// A refund names its payment by custom_id, or by a link to the capture
async function findRefunded(resource) {
  const found = await findPayment(resource);
  if (found) return found;
  const captureId = resource?.links
    ?.find((link) => link.rel === "up")
    ?.href?.split("/")
    .pop();
  const query = captureId ? Payment.findOne({ captureId: { $eq: String(captureId) } }) : null;
  return query && query.select("+orderId +captureId");
}

async function settleLater(resource, outcome) {
  const found = await findPayment(resource);
  if (!found) return;
  if (!found.familyId) {
    // The family was deleted meanwhile: only the books
    if (outcome.status === "paid") {
      await Payment.updateOne(
        { _id: found._id, status: { $in: ["pending", "failed"] } },
        { $set: { status: "paid", paidAt: new Date() } },
      );
    }
    return;
  }
  await withAccount(found.familyId, async (account) => {
    // Read again: it may have been settled while we waited for the lock
    const payment = await findPayment(resource);
    await settle(account, payment, outcome);
  });
}

async function refunded(resource, { whole = false } = {}) {
  const payment = await findRefunded(resource);
  if (!payment) return;
  // The payment itself is not settled yet: PayPal sends this again later
  if (payment.status === "pending") throw new AppError(409, "The payment is not settled yet");
  const total =
    resource.seller_payable_breakdown?.total_refunded_amount?.value ?? resource.amount?.value;
  const cents = whole ? payment.amountCents : toCents(total);
  if (!Number.isFinite(cents)) return;
  // Compute the delta against the stored total in the same write as the history entry.
  const next = Math.min(payment.amountCents, cents);
  if (next <= 0) return;
  const at = new Date(resource.create_time);
  await Payment.updateOne(
    { _id: payment._id, $or: [{ refundedCents: { $lt: next } }, { refundedCents: null }] },
    [
      {
        $set: {
          refundedCents: next,
          ...(next === payment.amountCents ? { status: "refunded" } : {}),
          refunds: {
            $concatArrays: [
              { $ifNull: ["$refunds", []] },
              [
                {
                  amountCents: { $subtract: [next, { $ifNull: ["$refundedCents", 0] }] },
                  at: Number.isNaN(at.getTime()) ? new Date() : at,
                },
              ],
            ],
          },
        },
      },
    ],
    { updatePipeline: true },
  );
}

async function methodGone(vaultId) {
  if (typeof vaultId !== "string") return;
  const owner = await BillingAccount.findOne({ "methods.vaultId": vaultId }).select("familyId");
  if (!owner) return;
  await withAccount(owner.familyId, (account) => {
    const method = account.methods.find((item) => item.vaultId === vaultId);
    if (!method) return;
    account.methods.pull(method._id);
    if (method._id.equals(account.defaultMethodId)) {
      account.defaultMethodId = account.methods[0]?._id ?? null;
    }
  });
}

export async function onPayPalEvent({ event_type: type, resource }) {
  switch (type) {
    case "PAYMENT.CAPTURE.COMPLETED":
      return settleLater(resource, { status: "paid", captureId: resource.id });
    case "PAYMENT.CAPTURE.DENIED":
    case "PAYMENT.CAPTURE.DECLINED":
      return settleLater(resource, { status: "failed", reason: "CAPTURE_DECLINED" });
    case "PAYMENT.CAPTURE.REFUNDED":
      return refunded(resource);
    case "PAYMENT.CAPTURE.REVERSED":
      return refunded(resource, { whole: true });
    case "VAULT.PAYMENT-TOKEN.DELETED":
      return methodGone(resource?.id);
    default:
      return undefined;
  }
}
