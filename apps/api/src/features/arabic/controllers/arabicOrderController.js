// The Arabic planet's levels on Planets Content: their items in the order children learn them, and
// changing that order (src/features/arabic/services/arabicOrder.js).
import AppError from "../../../shared/AppError.js";
import ArabicPlan from "../models/ArabicPlan.js";
import { recordAudit } from "../../../shared/security/audit.js";
import {
  ARABIC_LEVELS,
  LEVEL_STAGES,
  cutIntoDays,
  inOrder,
  showLevel,
} from "../services/arabicOrder.js";
import { PER_DAY } from "../services/arabicDay.js";

/** GET /content/arabic-levels: every level with its items, in order. */
export async function listArabicLevels(req, res) {
  const saved = new Map((await ArabicPlan.find().lean()).map((order) => [order.level, order]));
  res.status(200).json({
    status: "success",
    levels: ARABIC_LEVELS.map((level) => showLevel(level, saved.get(level))),
  });
}

/** PUT /content/arabic-levels/:level/order: every item of the level, in its new order. */
export async function saveArabicOrder(req, res) {
  const { level } = req.params;
  if (!ARABIC_LEVELS.includes(level)) throw new AppError(404, "Unknown level");
  const stage = LEVEL_STAGES[level];
  const items = req.body.items.map(String);
  // An item was added or deleted since the page opened: it must be read again
  const now = new Set(inOrder(stage));
  if (items.length !== now.size || items.some((code) => !now.has(code))) {
    throw new AppError(409, "This level's items have changed. Load them again.");
  }
  const saved = await ArabicPlan.findOneAndUpdate(
    { level },
    { $set: { days: cutIntoDays(items, PER_DAY[stage]), updatedBy: req.user._id } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();
  await recordAudit({
    actor: req.user,
    action: "planet_order.saved",
    target: { type: "ArabicPlan", id: saved._id },
    meta: { field: `arabic ${level}`, reason: `${items.length} items` },
  });
  res.status(200).json({ status: "success", level: showLevel(level, saved) });
}
