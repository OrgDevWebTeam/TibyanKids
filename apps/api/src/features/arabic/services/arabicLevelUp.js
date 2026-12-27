// When a child may move up an Arabic level: every item of the plan finished, and a teacher confirms.
import ArabicAttempt from "../models/ArabicAttempt.js";
import { ARABIC_STAGE, levelOf } from "../../progress/services/levelName.js";
import { tracksOf } from "../../progress/services/tracks.js";
import { ARABIC_STAGES_IN_ORDER, COUNTED, TRIES, arabicLevelFor, isFinished } from "./arabicDay.js";
import { stageCodes } from "./arabicOrder.js";

/** The first level of the next stage, by stage; none after sentences. */
const NEXT_LEVEL = Object.freeze({ letters: 2, words: 4, sentences: null });

/** The codes of a stage's items the child has finished. */
function finishedCodes(stage, attempts) {
  if (stage === "letters") {
    return new Set(attempts.filter((a) => a.correct).map((a) => a.itemCode));
  }
  const reads = new Map();
  for (const { itemCode, correct } of attempts) {
    const read = reads.get(itemCode) ?? { accepted: false, tries: 0 };
    read.accepted ||= correct;
    read.tries = Math.min(read.tries + 1, TRIES);
    reads.set(itemCode, read);
  }
  return new Set([...reads].filter(([, read]) => isFinished(read)).map(([code]) => code));
}

/** How many of a stage's items the child finished, before a moment if one is given. */
export async function finishedItems(child, stage, dbSession = null, before = null) {
  const attempts = await ArabicAttempt.find({
    childId: child._id,
    stage,
    ...COUNTED,
    ...(before ? { createdAt: { $lt: before } } : {}),
  })
    .select("itemCode correct")
    .session(dbSession)
    .lean();
  const done = finishedCodes(stage, attempts);
  // The items of the content admin's plan of the level, or every item of the stage
  return (await stageCodes(stage, dbSession)).filter((code) => done.has(code)).length;
}

/** Whether the child finished enough for the next Arabic level. */
export async function getArabicLevelUpEligibility(child, dbSession = null) {
  const { arabicLevel: currentLevel } = await tracksOf(child);
  const own = arabicLevelFor(currentLevel);
  // A teacher can set the child's level above their Arabic one: the child then learns that level's stage
  const at = (stage) => ARABIC_STAGES_IN_ORDER.indexOf(stage);
  const level = ARABIC_STAGE[levelOf(child)];
  const stage = own && at(level) > at(own) ? level : own;

  const result = {
    track: "arabic",
    currentLevel,
    stage,
    nextLevel: stage ? NEXT_LEVEL[stage] : null,
    finished: 0,
    required: stage ? (await stageCodes(stage, dbSession)).length : 0,
    eligible: false,
  };

  if (result.nextLevel === null) return result;

  result.finished = await finishedItems(child, stage, dbSession);
  result.eligible = result.finished === result.required;
  return result;
}
