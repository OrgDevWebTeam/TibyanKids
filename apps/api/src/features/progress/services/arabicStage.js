// What a child learns on the Arabic planet: the stage of the child's one level, as on every other
// planet (Mohammad, 2026-12-21). A beginner starts with the letters, whatever the Arabic placement
// test alone said.
import { ARABIC_STAGES_IN_ORDER, arabicLevelFor } from "../../arabic/services/arabicDay.js";
import { finishedItems } from "../../arabic/services/arabicLevelUp.js";
import { stageCodes } from "../../arabic/services/arabicOrder.js";
import { ARABIC_STAGE, levelOf } from "./levelName.js";
import { tracksOf } from "./tracks.js";

/** What the child learns in Arabic now, or null before the placement test. */
export async function arabicStage(child, { before = null } = {}) {
  // With the level finished, a child whose own Arabic is higher goes on, so the planet is never empty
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
