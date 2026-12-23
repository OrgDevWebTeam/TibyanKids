// The content admin's Arabic plan of each level (src/arabic/arabicPlan.js): read, save or clear.
// A cleared level learns every item of its stage again.
import AppError from "../utils/AppError.js";
import ArabicPlan from "../Models/ArabicPlan.js";
import { recordAudit } from "../utils/audit.js";
import { ARABIC_PLAN_LEVELS, planProblem, showPlan } from "../arabic/arabicPlan.js";

/** The level in the address, or a 404 for any other word. */
function levelOf(req) {
  const { level } = req.params;
  if (!ARABIC_PLAN_LEVELS.includes(level)) throw new AppError(404, "Unknown level");
  return level;
}

/** GET /content/arabic-plans: the plan of every level, with the items it can choose from. */
export async function listArabicPlans(req, res) {
  const plans = await ArabicPlan.find().lean();
  const byLevel = new Map(plans.map((plan) => [plan.level, plan]));
  res.status(200).json({
    status: "success",
    plans: ARABIC_PLAN_LEVELS.map((level) =>
      showPlan(level, byLevel.get(level), { withOptions: true }),
    ),
  });
}

/** PUT /content/arabic-plans/:level: sets the level's days, in order. */
export async function saveArabicPlan(req, res) {
  const level = levelOf(req);
  const days = req.body.days.map((codes) => codes.map(String));
  const problem = planProblem(level, days);
  if (problem) throw new AppError(400, problem);

  const plan = await ArabicPlan.findOneAndUpdate(
    { level },
    { $set: { days, updatedBy: req.user._id } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();
  await recordAudit({
    actor: req.user,
    action: "arabic_plan.saved",
    target: { type: "ArabicPlan", id: plan._id },
    meta: { field: level, reason: `${days.length} days, ${days.flat().length} items` },
  });
  res.status(200).json({ status: "success", plan: showPlan(level, plan) });
}

/** DELETE /content/arabic-plans/:level: the level learns every item of its stage again. */
export async function clearArabicPlan(req, res) {
  const level = levelOf(req);
  const plan = await ArabicPlan.findOneAndDelete({ level }).lean();
  if (plan) {
    await recordAudit({
      actor: req.user,
      action: "arabic_plan.cleared",
      target: { type: "ArabicPlan", id: plan._id },
      meta: { field: level },
    });
  }
  res.status(200).json({ status: "success", plan: showPlan(level, null) });
}
