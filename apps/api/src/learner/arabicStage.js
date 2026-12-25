// What a child learns on the Arabic planet: the stage of the child's one level, as on every other
// planet (Mohammad, 2026-12-21). A beginner starts with the letters, whatever the Arabic placement
// test alone said.
import { ARABIC_STAGES_IN_ORDER, arabicLevelFor } from "../arabic/arabicDay.js";
import { finishedItems } from "../arabic/arabicLevelUp.js";
import { stageCodes } from "../arabic/arabicOrder.js";
import { settings } from "../config/platformSettings.js";
import { dayOf, startOfDay } from "../summaries/days.js";
import { ARABIC_STAGE, levelOf } from "./levelName.js";

/**
 * The child's stage today, or null before the Arabic placement test. Once every item of the level
 * was finished before today, a child whose own Arabic level is already higher goes on to the next
 * stage, so the planet is never empty while the Quran catches up.
 */
export async function arabicStage(child, now = new Date()) {
  const track = arabicLevelFor(child.arabicLevel);
  if (!track) return null;
  const order = ARABIC_STAGES_IN_ORDER;
  const start = startOfDay(dayOf(now, settings.timeZone), settings.timeZone);
  let at = order.indexOf(ARABIC_STAGE[levelOf(child)]);
  while (at < order.indexOf(track)) {
    const required = (await stageCodes(order[at])).length;
    if ((await finishedItems(child, order[at], null, start)) < required) break;
    at += 1;
  }
  return order[at];
}
