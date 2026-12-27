// What each level of the Arabic planet teaches, in order (beginner: letters, intermediate: words,
// advanced: sentences): every item of the level's stage, in sets of a few (PER_DAY). The content admin
// changes the order on Planets Content; the days are not planned (Mohammad, 2026-12-25). An item that
// is not in the saved order, such as a new letter, comes after the others.
import ArabicPlan from "../models/ArabicPlan.js";
import { PER_DAY } from "./arabicDay.js";
import { ARABIC } from "./arabicItems.js";

/** The stage of each level (as src/features/progress/services/childLevel.js). */
export const LEVEL_STAGES = Object.freeze({
  beginner: "letters",
  intermediate: "words",
  advanced: "sentences",
});
export const ARABIC_LEVELS = Object.freeze(Object.keys(LEVEL_STAGES));

/** A list cut into days of `size` items. */
export function cutIntoDays(codes, size) {
  const days = [];
  for (let start = 0; start < codes.length; start += size)
    days.push(codes.slice(start, start + size));
  return days;
}

/** Every code of the stage: the saved order's first, without those that are gone, then the others. */
export function inOrder(stage, saved) {
  const all = ARABIC[stage].map((item) => item.code);
  const known = new Set(all);
  const first = new Set((saved?.days ?? []).flat().filter((code) => known.has(code)));
  return [...first, ...all.filter((code) => !first.has(code))];
}

/** The codes a stage teaches, in order, read from the database. Meanings have no order. */
export async function stageCodes(stage, dbSession = null) {
  const level = ARABIC_LEVELS.find((name) => LEVEL_STAGES[name] === stage);
  const saved = level
    ? await ArabicPlan.findOne({ level }).select("days").session(dbSession).lean()
    : null;
  return inOrder(stage, saved);
}

/** The sets a stage teaches: its codes, PER_DAY in each. */
export const stageDays = async (stage, dbSession = null) =>
  cutIntoDays(await stageCodes(stage, dbSession), PER_DAY[stage]);

/** An item as the content admin sees it: its text and what it means. */
function show(stage, item) {
  if (stage === "letters") return { code: item.code, text: item.letter, meaning: item.name };
  if (stage === "words") return { code: item.code, text: item.word, meaning: item.meaning };
  return { code: item.code, text: item.sentence, meaning: { ar: null, en: item.en } };
}

/** A level as the API shows it: its stage and its items in order. */
export function showLevel(level, saved) {
  const stage = LEVEL_STAGES[level];
  const items = new Map(ARABIC[stage].map((item) => [item.code, item]));
  return { level, stage, items: inOrder(stage, saved).map((code) => show(stage, items.get(code))) };
}
