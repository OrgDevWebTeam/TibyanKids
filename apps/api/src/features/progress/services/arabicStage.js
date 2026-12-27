// What a child learns on the Arabic planet: the stage of the child's one level, as on every other
// planet (Mohammad, 2026-12-21). A beginner starts with the letters, whatever the Arabic placement
// test alone said.
import { ARABIC_STAGES_IN_ORDER, arabicLevelFor } from "../../arabic/services/arabicDay.js";
import { finishedItems } from "../../arabic/services/arabicLevelUp.js";
import { stageCodes } from "../../arabic/services/arabicOrder.js";
import { ARABIC_STAGE, levelOf } from "./levelName.js";
import { tracksOf } from "./tracks.js";

/**
 * The child's stage now, or null before the Arabic placement test. Once every item of the level is
 * finished, a child whose own Arabic level is already higher goes on to the next stage, so the
 * planet is never empty while the Quran catches up. `before`: the stage as it was at that moment.
 * On a plan without the test, a child who was never tested starts with the letters (tracks.js).
 */
export async function arabicStage(child, { before = null } = {}) {
  const track = arabicLevelFor((await tracksOf(child)).arabicLevel);
  if (!track) return null;
  const order = ARABIC_STAGES_IN_ORDER;
  let at = order.indexOf(ARABIC_STAGE[levelOf(child)]);
  while (at < order.indexOf(track)) {
    const required = (await stageCodes(order[at])).length;
    if ((await finishedItems(child, order[at], null, before)) < required) break;
    at += 1;
  }
  return order[at];
}
