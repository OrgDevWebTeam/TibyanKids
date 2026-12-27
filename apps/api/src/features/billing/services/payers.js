// Who really pays (docs/contracts/admin-subscriptions.md). A plan can be open without any money: a free
// trial, a coupon for all of it, or a plan an admin gave. Those never count as paying.
import Payment from "../models/Payment.js";
import { FREE } from "./accountTypes.js";
import { isTest } from "./revenue.js";

const TEST = ["mock", "sandbox"];
/** Payments that count here: test payments never count beside real ones. */
export const countedMode = () => (isTest() ? { $in: TEST } : { $nin: TEST });

/** Money that came in, also when it was given back later. A coupon can make a payment of 0. */
const isMoney = ({ amountCents }) => amountCents !== 0;

/**
 * For the parents on a plan (readAccounts): how the plan was activated, when its money began to come
 * in, and who pays. A coupon can cover the first payment: then the plan is activated without money.
 * @returns {{ activated: Map<string, { at: Date, coupon: object|null }>, starts: Map<string, Date>,
 *   paying: Set<string> }} by the parent's id
 */
export async function payersOf(plans, session) {
  const parents = new Map(
    [...plans]
      .filter(([, account]) => account.type !== FREE && account.state !== "granted")
      .map(([parentId, account]) => [String(account.familyId), parentId]),
  );
  const payments = await Payment.find({
    familyId: { $in: [...parents.keys()] },
    receiptNumber: { $exists: true },
    mode: countedMode(),
  })
    .select("familyId kind amountCents status paidAt coupon.code coupon.percent")
    .sort({ paidAt: 1, _id: 1 })
    .session(session)
    .lean();
  const byParent = Map.groupBy(payments, ({ familyId }) => parents.get(String(familyId)));

  const activated = new Map();
  const starts = new Map();
  const paying = new Set();
  for (const [parentId, all] of byParent) {
    // Only this plan's: a free start after an older plan that was paid has no payment yet
    const from = all.findLastIndex(({ kind }) => kind === "start");
    const own = all.slice(Math.max(0, from));
    const { paidAt, coupon } = own[0];
    activated.set(parentId, {
      at: paidAt,
      coupon: coupon?.code ? { code: coupon.code, percent: coupon.percent } : null,
    });
    const first = own.find(isMoney);
    if (first) starts.set(parentId, first.paidAt);

    const { state, trial, paidCents } = plans.get(parentId);
    const open = ["active", "cancelled"].includes(state) && !trial;
    // paidCents is what was paid for the time that is open now; it is only kept when that is not the price
    if (open && paidCents !== 0 && first && all.findLast(isMoney).status !== "refunded")
      paying.add(parentId);
  }
  return { activated, starts, paying };
}
