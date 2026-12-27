// What a family's plan allows now (docs/contracts/admin-plans.md, "Limits"). A platform admin sets the
// limits of each plan, and a change is for every family on it at once: nothing is kept with the
// subscription. A family with more seats in group sessions than its plan allows keeps them and cannot
// add more. One with more children keeps them all, but only the ones added first are open: the others
// are locked until the plan has a place for them. Weekly lessons follow the plan the family has now
// (features/teaching/services/planLessons.js).
import BillingAccount from "../models/BillingAccount.js";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import AppError from "../../../shared/AppError.js";
import { FREE, accountType } from "./accountTypes.js";
import { refreshPlans } from "./planSettings.js";
import { limitsOfPlan } from "./plans.js";
import { CUSTOM_KEY } from "./planLines.js";

/** The answer of everything a plan refuses. The app reads the code and offers the plans. */
export const overLimit = (message) => new AppError(409, message, "plan_limit");

/** The family's limits now; null is no limit, and 0 minutes a planet that is not in the plan. */
export const limitsOfFamily = async (familyId, now) => (await planOfFamily(familyId, now)).limits;

/** The key of the plan a family has now ("free" without one), with its limits. */
export async function planOfFamily(familyId, now = new Date()) {
  const [account] = await Promise.all([
    BillingAccount.findOne({ familyId }).select("subscription").lean(),
    refreshPlans(),
  ]);
  const subscription = account?.subscription;
  const { type } = accountType(subscription, now);
  const plan = type === FREE ? { key: FREE } : subscription.plan;
  const limits = { ...limitsOfPlan(plan), shared: type === CUSTOM_KEY && !plan.picked };
  return { key: type, limits };
}

/** The ids of the children beyond the plan's number; those added first keep their places. */
export async function childrenBeyond(familyId, most) {
  if (most === null) return new Set();
  const children = await Child.find({ familyId, status: { $ne: "archived" } })
    .sort({ createdAt: 1, _id: 1 })
    .skip(most)
    .select("_id")
    .lean();
  return new Set(children.map(({ _id }) => String(_id)));
}

/** Whether the family's plan has no place for this child now. */
export async function isChildLocked(childId, familyId) {
  const { children: most } = await limitsOfFamily(familyId);
  return (await childrenBeyond(familyId, most)).has(String(childId));
}

/** 409 `child_locked` for a child the family's plan has no place for. */
export async function assertChildOpen(childId, familyId) {
  if (await isChildLocked(childId, familyId))
    throw new AppError(409, "The family's plan has no place for this child", "child_locked");
}

/** Makes two changes of one family wait for each other, so a count in the transaction is right. */
export const holdFamily = (familyId, session) =>
  Family.updateOne({ _id: familyId }, { $currentDate: { updatedAt: true } }, { session });
