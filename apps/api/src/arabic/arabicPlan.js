// The content admin's Arabic plan for each level: the days of the level's stage, each with the
// items the child learns that day, in order (beginner: letters, intermediate: words, advanced:
// sentences). Only the app's own items can be chosen: each has its recordings and its AI check.
// Models/ArabicPlan.js stores the plans. A level without a plan learns every item of its stage, a
// few a day (PER_DAY), as before plans existed.
import ArabicPlan from "../Models/ArabicPlan.js";
import { PER_DAY } from "./arabicDay.js";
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

/** The most days a plan can have, and the most items in one day. */
export const MAX_PLAN_DAYS = 365;
export const MAX_DAY_ITEMS = 10;

const allCodes = (stage) => ARABIC[stage].map((item) => item.code);
const levelOfStage = (stage) => ARABIC_PLAN_LEVELS.find((level) => PLAN_STAGES[level] === stage);

/** Why these days cannot be the level's plan, or null. */
export function planProblem(level, days) {
  const codes = new Set(allCodes(PLAN_STAGES[level]));
  const items = days.flat();
  if (items.length < MIN_PLAN_ITEMS) return `A plan has at least ${MIN_PLAN_ITEMS} items`;
  if (new Set(items).size !== items.length) return "An item is chosen twice";
  const wrong = items.find((code) => !codes.has(code));
  if (wrong) return `${wrong} is not one of this level's items`;
  return null;
}

/** A list cut into days of `size` items. */
export function cutIntoDays(codes, size) {
  const days = [];
  for (let start = 0; start < codes.length; start += size)
    days.push(codes.slice(start, start + size));
  return days;
}

/** The days a stage teaches under this plan: all the stage's items, PER_DAY a day, without one. */
export const planDays = (stage, plan) => plan?.days ?? cutIntoDays(allCodes(stage), PER_DAY[stage]);

/** The days a stage teaches now, read from the database. Meanings have no plan. */
export async function stageDays(stage, dbSession = null) {
  const level = levelOfStage(stage);
  if (!level) return [allCodes(stage)];
  const plan = await ArabicPlan.findOne({ level }).select("days").session(dbSession).lean();
  return planDays(stage, plan);
}

/** The codes a stage teaches now, in order, read from the database. */
export const stageCodes = async (stage, dbSession = null) =>
  (await stageDays(stage, dbSession)).flat();

/** What the content admin chooses from: each item of the stage, with what it means. */
function optionsOf(stage) {
  return ARABIC[stage].map((item) => {
    if (stage === "letters") return { code: item.code, text: item.letter, meaning: item.name };
    if (stage === "words") return { code: item.code, text: item.word, meaning: item.meaning };
    return { code: item.code, text: item.sentence, meaning: { ar: null, en: item.en } };
  });
}

/** The plan as the API shows it; `days` is null where the level has none. */
export const showPlan = (level, plan, { withOptions = false } = {}) => ({
  level,
  stage: PLAN_STAGES[level],
  days: plan?.days ?? null,
  updatedAt: plan?.updatedAt ?? null,
  ...(withOptions ? { options: optionsOf(PLAN_STAGES[level]) } : {}),
});
