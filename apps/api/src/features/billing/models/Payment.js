import mongoose from "mongoose";
import { planSchema } from "./BillingAccount.js";

const id = mongoose.Schema.Types.ObjectId;

// One charge of a family. It is saved before PayPal is asked, so a charge whose answer was lost can
// still be found and settled. Kept for the accounts when the family is deleted, without who paid.
const paymentSchema = new mongoose.Schema(
  {
    // Removed when the family is deleted
    familyId: { type: id, ref: "Family", default: null },

    // What was paid: start | upgrade | switch | due | resume | renewal (src/features/billing/services/quote.js)
    kind: {
      type: String,
      enum: ["start", "upgrade", "switch", "due", "resume", "renewal"],
      required: true,
      immutable: true,
    },

    // The same key is the same payment: the app's id for one press of the button, or the renewal
    requestKey: { type: String, required: true, immutable: true, maxlength: 100 },

    // 0 when a coupon covers all of it: PayPal is not asked, and the family still gets its receipt
    amountCents: { type: Number, min: 0, required: true, immutable: true },
    currency: { type: String, required: true, immutable: true },
    plan: { type: planSchema, required: true, immutable: true },

    // What a coupon took off (src/features/billing/services/coupons.js). amountCents is what is left
    coupon: {
      type: new mongoose.Schema(
        {
          code: { type: String, required: true },
          percent: { type: Number, required: true },
          offCents: { type: Number, min: 0, required: true },
        },
        { _id: false },
      ),
      default: undefined,
      immutable: true,
    },

    // pending: PayPal has not said yet whether the money was taken
    status: { type: String, enum: ["pending", "paid", "failed", "refunded"], default: "pending" },
    // Why it failed, for the team (PayPal's own code)
    failure: { type: String, maxlength: 100, default: null },
    refundedCents: { type: Number, min: 0, default: 0 },
    // Each refund and when PayPal made it. One from before this was kept is in refundedCents only
    refunds: {
      type: [
        new mongoose.Schema(
          {
            amountCents: { type: Number, min: 1, required: true },
            at: { type: Date, required: true },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },

    // A refund an admin asked for that PayPal has not finished. The same `key` is the same refund
    refundTry: {
      type: new mongoose.Schema(
        {
          key: { type: String, required: true },
          amountCents: { type: Number, min: 1, required: true },
          // What is refunded in all once this one is done
          totalCents: { type: Number, min: 1, required: true },
          at: { type: Date, required: true },
          refundId: { type: String },
        },
        { _id: false },
      ),
      default: undefined,
    },

    // PAYPAL_MODE when it was made. Only "live" moved real money: Revenue never counts it with others
    mode: { type: String, enum: ["off", "mock", "sandbox", "live"], immutable: true },

    // What the subscription becomes once this is paid, and whether that was done
    change: {
      type: new mongoose.Schema(
        {
          status: { type: String, required: true },
          plan: { type: planSchema, required: true },
          periodStart: { type: Date, required: true },
          periodEnd: { type: Date, required: true },
          anchorDay: { type: Number, required: true },
          paidCents: { type: Number, min: 0 },
        },
        { _id: false },
      ),
      required: true,
      immutable: true,
    },
    appliedAt: { type: Date, default: null },

    // Copies, so an old receipt never changes
    receiptNumber: { type: String },
    paidAt: { type: Date, default: null },
    paidWith: { type: String, default: null },
    billedTo: { type: Object, default: null },
    // The company that sold it (Settings, Payments)
    seller: { type: Object, default: null },

    methodId: { type: id, default: null },
    orderId: { type: String, select: false },
    captureId: { type: String, select: false },
  },
  { timestamps: true },
);

paymentSchema.index(
  { familyId: 1, requestKey: 1 },
  { unique: true, partialFilterExpression: { familyId: { $type: "objectId" } } },
);
paymentSchema.index(
  { receiptNumber: 1 },
  { unique: true, partialFilterExpression: { receiptNumber: { $exists: true } } },
);
paymentSchema.index({ createdAt: -1, _id: -1 });
paymentSchema.index({ familyId: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: 1 });
paymentSchema.index({ captureId: 1 }, { sparse: true });

const Payment = mongoose.model("Payment", paymentSchema);
export default Payment;

// The last receipt number of each year. Numbers are never reused, also after a deletion.
const ReceiptCounter = mongoose.model(
  "ReceiptCounter",
  new mongoose.Schema({ _id: Number, last: { type: Number, default: 0 } }),
);

/** The next receipt number: "TK-2026-000001". */
export async function nextReceiptNumber(date) {
  const year = date.getUTCFullYear();
  const { last } = await ReceiptCounter.findOneAndUpdate(
    { _id: year },
    { $inc: { last: 1 } },
    { upsert: true, returnDocument: "after" },
  );
  return `TK-${year}-${String(last).padStart(6, "0")}`;
}
