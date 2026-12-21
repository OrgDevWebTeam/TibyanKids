// The child's Quran lesson now (rules in src/quran/quranLessons.js): the open one, the one the
// teacher asked for again, or a new one of the plan, once a day.
import config from "../config/env.js";
import QuranLesson from "../Models/QuranLesson.js";
import { dayOf } from "../summaries/days.js";
import { arrangedAyat, planOf } from "./childPlan.js";
import { lessonSize, NO_LESSON, nextLesson } from "./quranLessons.js";
import { planAyat, recitationLevelFor } from "./quranPlan.js";

/** Today in the family's time zone (YYYY-MM-DD). */
export const lessonDay = (now = new Date()) => dayOf(now, config.familyTimeZone);

/**
 * `{ lesson }`, or `{ none }` (NO_LESSON) when today's lesson is done or the plan is finished.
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

  if (await QuranLesson.exists({ ...mine, status: "done", day })) return { none: NO_LESSON.done };

  const plan = await planOf(child);
  const arranged = plan ? null : await arrangedAyat(child);
  const last = arranged
    ? null
    : await QuranLesson.findOne({ ...mine, status: "done", repeatOf: null })
        .sort({ createdAt: -1, _id: -1 })
        .lean();
  const next = nextLesson(
    arranged ?? planAyat(plan),
    last && { surah: last.surah, ayah: last.toAyah },
    lessonSize(plan),
  );
  if (!next) return { none: NO_LESSON.planDone };
  try {
    const lesson = await QuranLesson.create({
      familyId: child.familyId,
      ...mine,
      ...next,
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
