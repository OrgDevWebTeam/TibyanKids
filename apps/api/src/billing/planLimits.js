// What a family's plan allows now (docs/contracts/admin-plans.md, "Limits"). A platform admin sets the
// limits of each plan, and a change is for every family on it at once: nothing is kept with the
// subscription. A family with more children or seats in group sessions than its plan allows keeps them
// and cannot add more. Weekly lessons follow the plan the family has now (teaching/planLessons.js).
import BillingAccount from "../Models/BillingAccount.js";
import Family from "../Models/Family.js";
import AppError from "../utils/AppError.js";
import { FREE, accountType } from "./accountTypes.js";
import { refreshPlans } from "./planSettings.js";
import { CUSTOM_KEY, limitsOfPlan } from "./plans.js";

/** The answer of everything a plan refuses. The app reads the code and offers the plans. */
export const overLimit = (message) => new AppError(409, message, "plan_limit");

/**
 * The limits of a family now, always read fresh. null in a number: no limit. `minutes` has a number
 * for each planet, 0 for one that is not in a custom plan. `shared`: the one-to-one
 * sessions are for all the children together, as a custom plan was bought at first.
 */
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

/**
 * Makes two changes of one family wait for each other, so what is counted inside the transaction is
 * right and the last place is given once.
 */
export const holdFamily = (familyId, session) =>
  Family.updateOne({ _id: familyId }, { $currentDate: { updatedAt: true } }, { session });
