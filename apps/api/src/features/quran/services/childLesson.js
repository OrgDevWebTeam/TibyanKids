// The child's Quran lesson now (rules in src/features/quran/services/quranLessons.js): the open one, or the
// plan's next day. Teachers could once ask for a lesson again ("waiting"): one asked for
// before that ended still opens.
import config from "../../../shared/settings/env.js";
import QuranLesson from "../models/QuranLesson.js";
import { dayOf } from "../../../shared/days.js";
import { arrangedAyat, planOf } from "./childPlan.js";
import { DEFAULT_AYAT_PER_LESSON, PLAN_DONE, nextLesson, nextPlanDay } from "./quranLessons.js";
import { ayatLeft } from "./levelUp.js";
import { planAyat, recitationLevelFor } from "./quranPlan.js";
import { AYAT } from "./referenceAyat.js";

/** Today in the family's time zone (YYYY-MM-DD). */
export const lessonDay = (now = new Date()) => dayOf(now, config.familyTimeZone);

/**
 * `{ lesson }`, or `{ none }` (PLAN_DONE) when every ayah of the plan is finished.
 * Opening the lesson waiting for the child, or a new one, is saved: a second request at the same
 * moment gets the same lesson.
 */
export async function currentLesson(child, now = new Date()) {
  const level = recitationLevelFor(child.quranLevel);
  const mine = { childId: child._id, level };
  const open = await QuranLesson.findOne({ ...mine, status: "open" });
  if (open) return { lesson: open };

  const day = lessonDay(now);
  const waiting = await QuranLesson.findOneAndUpdate(
    { ...mine, status: "waiting" },
    { $set: { status: "open", day } },
    { new: true },
  );
  if (waiting) return { lesson: waiting };

  const plan = await planOf(child);
  const arranged = plan ? null : await arrangedAyat(child);
  const last = await QuranLesson.findOne({ ...mine, status: "done", repeatOf: null })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  const after = last && { surah: last.surah, ayah: last.toAyah };
  // The plan's next day, or the next few ayat of every ayah (arranged or not)
  const next = plan
    ? nextPlanDay(plan.days, after)
    : nextLesson(arranged ?? AYAT, arranged ? null : after, DEFAULT_AYAT_PER_LESSON);
  const again = next ? null : lessonAgain(plan, await ayatLeft(child, planAyat(plan)));
  if (!next && !again) return { none: PLAN_DONE };
  try {
    const lesson = await QuranLesson.create({
      familyId: child.familyId,
      ...mine,
      ...(next ?? again),
      // So the plan does not start over after it
      ...(again && last ? { repeatOf: last._id } : {}),
      status: "open",
      day,
    });
    return { lesson };
  } catch (error) {
    // Opened at the same moment by another request: that one is the lesson
    if (error.code !== 11000) throw error;
    return { lesson: await QuranLesson.findOne({ ...mine, status: "open" }) };
  }
}

/** A lesson of the first ayat left, inside their own day of the plan; null with none left. */
function lessonAgain(plan, left) {
  const [first] = left;
  if (!first) return null;
  const inDay = (day, { surah, ayah }) =>
    day.surah === surah && ayah >= day.fromAyah && ayah <= day.toAyah;
  const day = plan?.days.find((one) => inDay(one, first));
  const ayat = day ? left.filter((ayah) => inDay(day, ayah)) : left;
  return nextLesson(ayat, null, day ? ayat.length : DEFAULT_AYAT_PER_LESSON);
}

/** The lesson is done once its session reaches its last ayah. */
export const finishLesson = (lessonId, now = new Date()) =>
  QuranLesson.updateOne(
    { _id: lessonId, status: "open" },
    { $set: { status: "done", doneAt: now } },
  );

/** How the API shows a lesson. */
export const showLesson = (lesson) => ({
  id: lesson._id,
  level: lesson.level,
  surah: lesson.surah,
  fromAyah: lesson.fromAyah,
  toAyah: lesson.toAyah,
  status: lesson.status,
  day: lesson.day,
  doneAt: lesson.doneAt,
  repeat: Boolean(lesson.repeatOf),
});
