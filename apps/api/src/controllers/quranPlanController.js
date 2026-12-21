// The content admin's Quran plan of each checker level (src/quran/quranPlan.js): read, save or
// clear. A cleared level practises every ayah of the prototype again.
import AppError from "../utils/AppError.js";
import QuranPlan from "../Models/QuranPlan.js";
import { recordAudit } from "../utils/audit.js";
import { RECITATION_LEVELS, planProblem, showPlan } from "../quran/quranPlan.js";
import { DEFAULT_AYAT_PER_LESSON } from "../quran/quranLessons.js";

/** The level in the address, or a 404 for any other word. */
function levelOf(req) {
  const { level } = req.params;
  if (!RECITATION_LEVELS.includes(level)) throw new AppError(404, "Unknown level");
  return level;
}

/** GET /content/quran-plans: the plan of every level, null fields where there is none. */
export async function listQuranPlans(req, res) {
  const plans = await QuranPlan.find().lean();
  const byLevel = new Map(plans.map((plan) => [plan.level, plan]));
  res.status(200).json({
    status: "success",
    plans: RECITATION_LEVELS.map((level) => showPlan(level, byLevel.get(level))),
  });
}

/** PUT /content/quran-plans/:level: sets the level's surah and range of ayat. */
export async function saveQuranPlan(req, res) {
  const level = levelOf(req);
  const problem = planProblem(req.body);
  if (problem) throw new AppError(400, problem);

  const { surah, fromAyah, toAyah } = req.body;
  const ayatPerLesson = req.body.ayatPerLesson ?? DEFAULT_AYAT_PER_LESSON;
  const plan = await QuranPlan.findOneAndUpdate(
    { level },
    { $set: { surah, fromAyah, toAyah, ayatPerLesson, updatedBy: req.user._id } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();
  await recordAudit({
    actor: req.user,
    action: "quran_plan.saved",
    target: { type: "QuranPlan", id: plan._id },
    meta: { field: level, reason: `${surah}:${fromAyah}-${toAyah}, ${ayatPerLesson} a lesson` },
  });
  res.status(200).json({ status: "success", plan: showPlan(level, plan) });
}

/** DELETE /content/quran-plans/:level: the level practises every ayah again. */
export async function clearQuranPlan(req, res) {
  const level = levelOf(req);
  const plan = await QuranPlan.findOneAndDelete({ level }).lean();
  if (plan) {
    await recordAudit({
      actor: req.user,
      action: "quran_plan.cleared",
      target: { type: "QuranPlan", id: plan._id },
      meta: { field: level },
    });
  }
  res.status(200).json({ status: "success", plan: showPlan(level, null) });
}
