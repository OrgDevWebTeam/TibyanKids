import Competency from "../../progress/models/Competency.js";
import { contentProblems } from "./contentProblems.js";
import { startOfDay } from "../../../shared/days.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { levelName } from "./contentLevels.js";
import { bandsOf, levelsOf } from "../../tasks/services/contentLinking.js";

/** Every level of the content is one the competency allows; content with no level fits none. */
const levelsFit = (allowed, levels) =>
  levels.length > 0 && levels.every((level) => allowed.includes(level));

export function matchesMapping(c, item) {
  return (
    c.active &&
    (!c.ageBands?.length || bandsOf(item).every((band) => c.ageBands.includes(band))) &&
    (!c.levels?.length || levelsFit(c.levels.map(levelName), levelsOf(item).map(levelName)))
  );
}
export async function mappingsFor(items, session = null) {
  const ids = items.flatMap((i) => i.competencies ?? []);
  const rows = await Competency.find({ _id: { $in: ids } })
    .session(session)
    .lean();
  return new Map(rows.map((c) => [String(c._id), c]));
}
/**
 * What still stops the reviewer: after approving, they pick a day or publish it themselves, at any
 * time (Mohammad, 2026-12-26). The day is their plan; nothing publishes on its own. Others still
 * wait for the day.
 */
export const byHand = (block) => (block === "unscheduled" || block === "future" ? null : block);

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
  if (startOfDay(item.publishDate, settings.timeZone) > now) return "future";
  return null;
}
