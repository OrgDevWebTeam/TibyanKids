import Progress from "../models/Progress.js";
import ArabicAttempt from "../../arabic/models/ArabicAttempt.js";
import QuranAttempt from "../../quran/models/QuranAttempt.js";
import Assessment from "../../placement/models/Assessment.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { dayOf } from "../../../shared/days.js";

// Elapsed seven-day periods, using family-local calendar dates.
export async function journeyWeeks(children, now = new Date()) {
  const ids = children.map((child) => child._id);
  const result = new Map(ids.map((id) => [String(id), 1]));
  if (!ids.length) return result;
  const earliest = (Model, field, filter = {}) =>
    Model.aggregate([
      { $match: { childId: { $in: ids }, ...filter, [field]: { $type: "date", $lte: now } } },
      { $group: { _id: "$childId", at: { $min: `$${field}` } } },
    ]);
  const groups = await Promise.all([
    earliest(Progress, "startedAt"),
    earliest(Progress, "completedAt", { status: "completed" }),
    earliest(ArabicAttempt, "createdAt"),
    earliest(QuranAttempt, "createdAt"),
    earliest(Assessment, "completedAt", { status: "completed" }),
  ]);
  const today = Date.parse(dayOf(now, settings.timeZone));
  for (const { _id, at } of groups.flat()) {
    const key = String(_id);
    const first = Date.parse(dayOf(at, settings.timeZone));
    result.set(key, Math.max(result.get(key), 1 + Math.floor((today - first) / 604800000)));
  }
  return result;
}
