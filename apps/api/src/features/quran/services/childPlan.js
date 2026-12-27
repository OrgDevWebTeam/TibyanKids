// The content admin's Quran plan a child practises now: the plan of their checker level, or null
// (every ayah of the prototype). Rules in src/features/quran/services/quranPlan.js.
import QuranLesson from "../models/QuranLesson.js";
import QuranPlan from "../models/QuranPlan.js";
import { arrange, orderOf } from "../../content/services/planetOrder.js";
import { AYAT } from "./referenceAyat.js";
import { recitationLevelFor } from "./quranPlan.js";

/** The Quran plan of the child's level, or null. */
export const planOf = (child, dbSession = null) =>
  QuranPlan.findOne({ level: recitationLevelFor(child.quranLevel) })
    .session(dbSession)
    .lean();

/** The ayat left in the content admin's order of the surahs; null when nobody arranged them. */
export async function arrangedAyat(child) {
  const order = await orderOf("quran");
  if (!order) return null;
  const done = await QuranLesson.find({
    childId: child._id,
    level: recitationLevelFor(child.quranLevel),
    status: "done",
    repeatOf: null,
  })
    .select("surah fromAyah toAyah")
    .lean();
  const left = AYAT.filter(
    ({ surah, ayah }) =>
      !done.some((l) => l.surah === surah && ayah >= l.fromAyah && ayah <= l.toAyah),
  );
  return arrange(left, order, ({ surah }) => surah);
}
