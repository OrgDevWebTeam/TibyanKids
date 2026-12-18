// The content admin's Quran plan a child practises now: the plan of their checker level, or null
// (every ayah of the prototype). Rules in src/quran/quranPlan.js.
import QuranPlan from "../Models/QuranPlan.js";
import { recitationLevelFor } from "./quranPlan.js";

export const planOf = (child, dbSession = null) =>
  QuranPlan.findOne({ level: recitationLevelFor(child.quranLevel) })
    .session(dbSession)
    .lean();
