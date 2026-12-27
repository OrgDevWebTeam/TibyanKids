import mongoose from "mongoose";
import { CYCLES, PLANETS, PLAN_KEY, TRACKS } from "../services/planLines.js";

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

const textSchema = new mongoose.Schema({ en: String, ar: String }, { _id: false });

const count = { type: Number, min: 0, required: true };
/** What a family picked in its custom plan, for each child (src/features/billing/services/plans.js). */
const pickedSchema = new mongoose.Schema(
  {
    // The minutes a day on each planet that was picked
    planets: {
      type: new mongoose.Schema(
        Object.fromEntries(PLANETS.map((planet) => [planet, { type: Number, min: 1 }])),
        { _id: false },
      ),
      required: true,
    },
    // A month
    oneToOne: count,
    groupSessions: count,
    teacherReview: { type: Boolean, required: true },
    levelUp: { type: Boolean, required: true },
  },
  { _id: false, minimize: false },
);

// A plan as it was when the family bought it (src/features/billing/services/plans.js)
export const planSchema = new mongoose.Schema(
  {
    key: { type: String, match: PLAN_KEY, required: true },
    // What the plan was called and what it said it gives. Not on plans from before it was kept
    name: { type: textSchema, default: undefined },
    items: {
      type: [
        new mongoose.Schema(
          { label: { type: textSchema, required: true }, count: { type: Number, default: null } },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    cycle: { type: String, enum: Object.keys(CYCLES), required: true },
    monthlyCents: cents,
    priceCents: cents,
    // 0: the plan says nothing about it
    children: { type: Number, min: 0, required: true },
    tracks: { type: Number, min: 0, required: true },
    // Custom plans from before `picked`
    trackList: [{ type: String, enum: TRACKS }],
    picked: { type: pickedSchema, default: undefined },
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
    // A platform admin gave this plan (src/features/billing/services/adminChange.js): it ends at periodEnd, unpaid
    granted: { type: Boolean, default: false },
    // What was paid for the open time, when an admin changed the plan in it. null: the plan's price
    paidCents: { type: Number, min: 0, default: null },
    // The coupon that is taken off the next payment, or a trial's first (src/features/billing/services/coupons.js)
    coupon: {
      type: new mongoose.Schema(
        { code: { type: String, required: true }, percent: { type: Number, required: true } },
        { _id: false },
      ),
      default: null,
    },
    // The higher price the family was told about, and when
    priceNotice: {
      type: new mongoose.Schema(
        { priceCents: cents, toldAt: { type: Date, required: true } },
        { _id: false },
      ),
      default: null,
    },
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
        // "paypal" or "card", from paypalClient.js. Not an enum: a test account from before can hold
        // another word, and must still be able to save (shownMethod in features/billing/services/payments.js)
        provider: { type: String, maxlength: 20, default: "paypal" },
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

    // Only one request or job works on a family's payments at a time (src/features/billing/services/billingLock.js)
    lockedUntil: { type: Date, default: null, select: false },
  },
  { timestamps: true },
);

billingAccountSchema.index({ "subscription.status": 1, "subscription.periodEnd": 1 });

const BillingAccount = mongoose.model("BillingAccount", billingAccountSchema);
export default BillingAccount;
