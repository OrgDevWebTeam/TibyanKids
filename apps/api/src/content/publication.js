import Competency from "../Models/Competency.js";
import { contentProblems } from "./contentProblems.js";
import { startOfDay } from "../summaries/days.js";
import config from "../config/env.js";
import { levelName } from "./contentLevels.js";
export const zone = config.familyTimeZone;
export function matchesMapping(c, item) {
  return (
    c.active &&
    (!c.ageBands?.length || c.ageBands.includes(item.ageBand)) &&
    (!c.levels?.length || c.levels.map(levelName).includes(levelName(item.level)))
  );
}
export async function mappingsFor(items, session = null) {
  const ids = items.flatMap((i) => i.competencies ?? []);
  const rows = await Competency.find({ _id: { $in: ids } })
    .session(session)
    .lean();
  return new Map(rows.map((c) => [String(c._id), c]));
}
export function publicationBlock(item, map, now = new Date()) {
  if (
    !item.reviewedBy ||
    !item.approvedAt ||
    !item.createdBy ||
    String(item.reviewedBy) === String(item.createdBy) ||
    item.status !== "approved"
  )
    return "approval";
  if (
    contentProblems(item, "publish").length ||
    !item.competencies.every((id) => {
      const c = map.get(String(id));
      return c && matchesMapping(c, item);
    })
  )
    return "mapping";
  if (!item.publishDate) return "unscheduled";
  if (startOfDay(item.publishDate, zone) > now) return "future";
  return null;
}
