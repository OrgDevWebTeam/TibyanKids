// The content admin's Arabic plan for each level: which items of the level's stage the child
// learns, and in what order (beginner: letters, intermediate: words, advanced: sentences). Only the
// app's own items can be chosen: each has its recordings and its AI check. Models/ArabicPlan.js
// stores the plans. A level without a plan learns every item of its stage, as before plans existed.
import ArabicPlan from "../Models/ArabicPlan.js";
import { ARABIC } from "./arabicItems.js";

/** The stage of each level (as src/learner/childLevel.js). */
export const PLAN_STAGES = Object.freeze({
  beginner: "letters",
  intermediate: "words",
  advanced: "sentences",
});
export const ARABIC_PLAN_LEVELS = Object.freeze(Object.keys(PLAN_STAGES));

/** Fewest items in a plan: a day's question offers three letters, or three words for a gap. */
export const MIN_PLAN_ITEMS = 3;

const allCodes = (stage) => ARABIC[stage].map((item) => item.code);
const levelOfStage = (stage) => ARABIC_PLAN_LEVELS.find((level) => PLAN_STAGES[level] === stage);

/** Why these items cannot be the level's plan, or null. */
export function planProblem(level, items) {
  const codes = new Set(allCodes(PLAN_STAGES[level]));
  if (new Set(items).size !== items.length) return "An item is chosen twice";
  const wrong = items.find((code) => !codes.has(code));
  if (wrong) return `${wrong} is not one of this level's items`;
  return null;
}

/** The codes a stage teaches under this plan, in order: all the stage's without one. */
export const planCodes = (stage, plan) => plan?.items ?? allCodes(stage);

/** The codes a stage teaches now, read from the database. Meanings have no plan. */
export async function stageCodes(stage, dbSession = null) {
  const level = levelOfStage(stage);
  if (!level) return allCodes(stage);
  const plan = await ArabicPlan.findOne({ level }).select("items").session(dbSession).lean();
  return planCodes(stage, plan);
}

/** What the content admin chooses from: each item of the stage, with what it means. */
function optionsOf(stage) {
  return ARABIC[stage].map((item) => {
    if (stage === "letters") return { code: item.code, text: item.letter, meaning: item.name };
    if (stage === "words") return { code: item.code, text: item.word, meaning: item.meaning };
    return { code: item.code, text: item.sentence, meaning: { ar: null, en: item.en } };
  });
}

/** The plan as the API shows it; `items` is null where the level has none. */
export const showPlan = (level, plan, { withOptions = false } = {}) => ({
  level,
  stage: PLAN_STAGES[level],
  items: plan?.items ?? null,
  updatedAt: plan?.updatedAt ?? null,
  ...(withOptions ? { options: optionsOf(PLAN_STAGES[level]) } : {}),
});
