// Coupons (docs/contracts/admin-coupons.md): a code a platform admin gives out, and which families
// used it. What a coupon says is never changed after it is made; it is only turned off or on.
import mongoose from "mongoose";
import { FREE_KEY, PLAN_KEY } from "../services/planLines.js";

const id = mongoose.Schema.Types.ObjectId;

/** How long a coupon can be open is written in these. */
export const COUPON_UNITS = Object.freeze(["day", "week", "month", "year"]);

/** A plan a family can have, or none. */
export const HOLDER = new RegExp(`^${FREE_KEY}$|${PLAN_KEY.source}`);

const fixed = { required: true, immutable: true };

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, match: /^[A-Z0-9-]{3,20}$/, unique: true, ...fixed },
    percent: { type: Number, min: 1, max: 100, ...fixed },
    // The plans it takes something off. Empty: all of them, also the ones that are added later
    plans: { type: [{ type: String, match: PLAN_KEY }], default: [], immutable: true },
    // Who can use it: the plan a family has now, "free" without one. Empty: every family
    holders: { type: [{ type: String, match: HOLDER }], default: [], immutable: true },
    startsAt: { type: Date, ...fixed },
    // The first moment it does not work any more. null: it has no end
    endsAt: { type: Date, default: null, immutable: true },
    // How the admin said it: "3 months"
    duration: {
      type: new mongoose.Schema(
        { count: { type: Number, ...fixed }, unit: { type: String, enum: COUPON_UNITS, ...fixed } },
        { _id: false },
      ),
      default: null,
      immutable: true,
    },
    // How many families can use it. null: any number
    maxFamilies: { type: Number, min: 1, default: null, immutable: true },
    // The places that are taken: every CouponUse has one
    used: { type: Number, min: 0, default: 0 },
    turnedOffAt: { type: Date, default: null },
  },
  { timestamps: true },
);

const Coupon = mongoose.model("Coupon", couponSchema);
export default Coupon;

const couponUseSchema = new mongoose.Schema(
  {
    couponId: { type: id, ref: "Coupon", ...fixed },
    familyId: { type: id, ref: "Family", ...fixed },
    // false: the place is kept while a payment is being confirmed
    done: { type: Boolean, default: false },
  },
  { timestamps: true },
);
couponUseSchema.index({ couponId: 1, familyId: 1 }, { unique: true });
couponUseSchema.index({ familyId: 1 });

export const CouponUse = mongoose.model("CouponUse", couponUseSchema);
