// Reads the plans a platform admin saved (docs/contracts/admin-plans.md) into plans.js. Every request
// that shows, sells or changes a plan reads them first, and so does each run of the billing job, so
// all servers sell at the same price at once.
import PlanSettings, { PLAN_SETTINGS_ID } from "../models/PlanSettings.js";
import { usePlanValues } from "./plans.js";
import { completeValues } from "./planLines.js";

/** The saved plans, with everything an older save lacks. */
export const savedValues = (saved) => completeValues(saved?.values);

/** Reads the saved plans, and gives their version. */
export async function refreshPlans() {
  const saved = await PlanSettings.findById(PLAN_SETTINGS_ID).lean();
  usePlanValues(savedValues(saved));
  return saved?.version ?? 0;
}

/** Without the saved prices nothing is sold: an old price is never used instead. */
export async function withPlans(_req, _res, next) {
  await refreshPlans();
  next();
}
