import mongoose from "mongoose";
import { CYCLES, PLAN_KEYS, TRACKS } from "../billing/plans.js";

const id = mongoose.Schema.Types.ObjectId;

export const CANCEL_REASONS = Object.freeze([
  "too_expensive",
  "not_used",
  "missing_something",
  "not_working",
  "other",
]);
export const BILLING_LIMITS = Object.freeze({ text: 120, address: 200, reason: 500, methods: 5 });

const cents = { type: Number, min: 0, required: true };

// A plan as it was when the family bought it (src/billing/plans.js)
export const planSchema = new mongoose.Schema(
  {
    key: { type: String, enum: PLAN_KEYS, required: true },
    cycle: { type: String, enum: Object.keys(CYCLES), required: true },
    monthlyCents: cents,
    priceCents: cents,
    children: { type: Number, min: 1, required: true },
    tracks: { type: Number, min: 1, required: true },
    trackList: [{ type: String, enum: TRACKS }],
    sessions: { type: Number, min: 0, required: true },
    // Whether `sessions` is for each child, or for the whole family
    perChild: { type: Boolean, required: true },
    teacherReview: { type: Boolean, default: false },
  },
  { _id: false },
);

const subscriptionSchema = new mongoose.Schema(
  {
    // ended: the family has no plan now. "Cancelled" in the app is `cancelledAt` on a plan that is
    // still open until the end of the paid time.
    status: {
      type: String,
      enum: ["trialing", "active", "past_due", "paused", "ended"],
      required: true,
    },
    plan: { type: planSchema, required: true },
    // The time that is paid (or free, in a trial). In past_due, periodEnd is when the payment was due.
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    anchorDay: { type: Number, min: 1, max: 31, required: true },
    // A smaller plan that starts at periodEnd
    pendingPlan: { type: planSchema, default: null },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, enum: [...CANCEL_REASONS, null], default: null },
    cancelDetails: { type: String, trim: true, maxlength: BILLING_LIMITS.reason, default: "" },
    // A pause: from periodEnd until `resumesAt`
    pausedFrom: { type: Date, default: null },
    resumesAt: { type: Date, default: null },
    // past_due only
    failedAttempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    // The periodEnd the family was already told about, so each payment is announced once
    toldAbout: { type: Date, default: null },
  },
  { _id: false },
);

// A family's payments side (docs/contracts/subscription.md): its plan, its saved PayPal accounts and cards, and
// what its receipts say. One document per family, so a change is always saved whole. No card number
// and no PayPal password ever reaches this server: only PayPal's own key for what is saved.
const billingAccountSchema = new mongoose.Schema(
  {
    familyId: { type: id, ref: "Family", required: true, immutable: true, unique: true },

    methods: [
      new mongoose.Schema({
        // The wallets are for the mock only, until a real one is connected
        provider: {
          type: String,
          enum: ["paypal", "card", "google_pay", "apple_pay"],
          default: "paypal",
        },
        // Lets us charge the account, so it never leaves the server
        vaultId: { type: String, required: true, select: false },
        // Already shortened: "sa•••@example.com", "Visa •••• 1234"
        label: { type: String, required: true, maxlength: 120 },
        // A card's only: PayPal's name for its brand, and its last month ("2030-12")
        brand: { type: String, maxlength: 20, default: null },
        expiry: { type: String, match: /^\d{4}-\d{2}$/, default: null },
        addedAt: { type: Date, required: true },
      }),
    ],
    defaultMethodId: { type: id, default: null },

    // The account the parent is approving at PayPal right now
    setup: {
      type: new mongoose.Schema(
        { id: { type: String, required: true }, startedAt: { type: Date, required: true } },
        { _id: false },
      ),
      default: null,
      select: false,
    },

    details: {
      type: new mongoose.Schema(
        {
          name: { type: String, trim: true, maxlength: BILLING_LIMITS.text },
          email: { type: String, trim: true, maxlength: 254 },
          street: { type: String, trim: true, maxlength: BILLING_LIMITS.address },
          city: { type: String, trim: true, maxlength: BILLING_LIMITS.text },
          country: { type: String, match: /^[A-Z]{2}$/ },
        },
        { _id: false },
      ),
      default: null,
    },

    subscription: { type: subscriptionSchema, default: null },

    // A family has one free trial
    trialUsedAt: { type: Date, default: null },

    // Only one request or job works on a family's payments at a time (src/billing/billingLock.js)
    lockedUntil: { type: Date, default: null, select: false },
  },
  { timestamps: true },
);

billingAccountSchema.index({ "subscription.status": 1, "subscription.periodEnd": 1 });

const BillingAccount = mongoose.model("BillingAccount", billingAccountSchema);
export default BillingAccount;
