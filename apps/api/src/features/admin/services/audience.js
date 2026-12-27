// Who gets an email a platform admin writes (docs/contracts/admin-emails.md).
// - "news" goes only to people who turned product news on, whoever the admin chose.
// - "offer" is a coupon. It goes to every parent the admin chose, also with product news off, but never
//   to one who pressed the link that stops offers.
// - "message" is about someone's account: anyone chosen by name, and never with a coupon.
import BillingAccount from "../../billing/models/BillingAccount.js";
import Coupon, { CouponUse } from "../../billing/models/Coupon.js";
import Family from "../../accounts/models/Family.js";
import User from "../../accounts/models/User.js";
import { stateOf } from "../../billing/services/coupons.js";
import { nameOf } from "../../billing/services/plans.js";
import { holderOf } from "../../billing/services/quote.js";
import AppError from "../../../shared/AppError.js";

/** The account and its email are in use. */
export const REACHABLE = Object.freeze({ status: "active", emailVerifiedAt: { $ne: null } });

/** Who gets product news: they turned it on, and the account and its email are in use. */
export const READERS = Object.freeze({
  ...REACHABLE,
  "preferences.notifications.productNews": true,
});

const FILTERS = Object.freeze({
  news: READERS,
  offer: { ...REACHABLE, "preferences.offersStoppedAt": null },
  message: REACHABLE,
});
/** The filter for who gets this kind of news. */
export const readersOf = (kind) => FILTERS[kind] ?? READERS;

/** The family and the plan of these parents now: Map of the parent's id to `{ familyId, holder }`. */
export async function plansOfParents(parentIds, now = new Date()) {
  const families = await Family.find({ parentId: { $in: parentIds } })
    .select("parentId")
    .lean();
  const accounts = await BillingAccount.find({ familyId: { $in: families.map(({ _id }) => _id) } })
    .select("familyId subscription")
    .lean();
  const subscriptions = new Map(accounts.map((a) => [String(a.familyId), a.subscription]));
  return new Map(
    families.map(({ _id, parentId }) => [
      String(parentId),
      { familyId: _id, holder: holderOf(subscriptions.get(String(_id)), now) },
    ]),
  );
}

/** The coupon with this code, or null without a code. 409 when it does not work now. */
export async function liveCoupon(code, now = new Date()) {
  if (!code) return null;
  const coupon = await Coupon.findOne({ code: { $eq: code } }).lean();
  if (!coupon || stateOf(coupon, now) !== "live")
    throw new AppError(409, "This coupon does not work now", "coupon_not_live");
  return coupon;
}

/** What the email says about a coupon. */
export const couponText = (coupon) =>
  coupon && {
    code: coupon.code,
    percent: coupon.percent,
    plans: coupon.plans.map((key) => nameOf(key).en),
    endsAt: coupon.endsAt,
    limited: coupon.maxFamilies !== null,
  };

/** The ids of the accounts that get the news, or null for everyone who has it turned on. */
export async function recipientsOf({ kind, audience, coupon }, now = new Date()) {
  if (audience.type === "all" && !coupon) return null;
  const byPlan = audience.type === "plans" || Boolean(coupon);
  const users = await User.find({
    ...readersOf(kind),
    ...(audience.type === "people" ? { _id: { $in: audience.ids } } : {}),
    ...(byPlan ? { role: "parent" } : {}),
  })
    .select("_id")
    .lean();
  const ids = users.map(({ _id }) => _id);
  if (!byPlan) return ids;

  const plans = await plansOfParents(ids, now);
  const used = new Set(
    coupon ? (await CouponUse.distinct("familyId", { couponId: coupon._id })).map(String) : [],
  );
  return ids.filter((id) => {
    const plan = plans.get(String(id));
    if (!plan) return false;
    if (audience.type === "plans" && !audience.plans.includes(plan.holder)) return false;
    if (coupon?.holders?.length && !coupon.holders.includes(plan.holder)) return false;
    return !used.has(String(plan.familyId));
  });
}

/** How many get it: the chosen ones, or everyone who reads this kind. */
export const countOf = async (kind, to) => (to ? to.length : User.countDocuments(readersOf(kind)));
