// Making and keeping the daily plans (BE-04). The rules themselves are in planDay.js; this file
// only reads what they need from the database and saves the result.
import config from "../../../shared/settings/env.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import Child from "../../children/models/Child.js";
import DailyPlan from "../models/DailyPlan.js";
import LearnerProfile from "../../progress/models/LearnerProfile.js";
import Progress from "../../progress/models/Progress.js";
import QuranAttempt from "../../quran/models/QuranAttempt.js";
import { buildProfile, rebuildLearnerProfile } from "../../progress/services/learnerProfile.js";
import { addDays, dayOf, startOfDay } from "../../../shared/days.js";
import { planDay, weekdayOf } from "./planDay.js";
import { arabicStage } from "../../progress/services/arabicStage.js";
import { arrangedAyat, planOf } from "../../quran/services/childPlan.js";
import { planAyat } from "../../quran/services/quranPlan.js";

const HOUR_MS = 60 * 60 * 1000;

/** The lesson the child touched last and has not finished, or null. */
async function lessonInProgress(childId) {
  const progress = await Progress.findOne({ childId, status: "in_progress" })
    .sort({ updatedAt: -1, _id: -1 })
    .select("contentId")
    .lean();
  return progress?.contentId ?? null;
}

/** Repeated Quran mistakes from the previous completed week. */
async function weeklyRepeatedErrors(child, date, timeZone) {
  const attempts = await QuranAttempt.find({
    childId: child._id,
    familyId: child.familyId,
    createdAt: {
      $gte: startOfDay(addDays(date, -7), timeZone),
      $lt: startOfDay(date, timeZone),
    },
  })
    .sort({ createdAt: 1, _id: 1 })
    .select("surah ayah result.decision result.findings teacherDecision teacherFindings createdAt")
    .lean();

  return buildProfile(attempts).repeatedErrors;
}

/**
 * The ayat the day's next ayah is chosen from. In the content admin's order of the surahs, a last
 * ayah whose lesson is done comes first, so the next one is the first of the next lesson.
 */
async function ayatFor(child, last) {
  const plan = await planOf(child);
  const arranged = plan ? null : await arrangedAyat(child);
  if (!arranged?.length) return planAyat(plan);
  const waiting = arranged.some(({ surah, ayah }) => surah === last?.surah && ayah === last.ayah);
  return last && !waiting ? [last, ...arranged] : arranged;
}

/** Makes the plan of one child for one day, or gives back the one that exists. */
export async function planFor(child, { date, timeZone = settings.timeZone } = {}) {
  const day = date ?? dayOf(new Date(), timeZone);
  const existing = await DailyPlan.findOne({ childId: child._id, date: day }).lean();
  if (existing) return existing;

  const profile =
    (await LearnerProfile.findOne({ childId: child._id }).lean()) ??
    (await rebuildLearnerProfile(child._id));
  const resume = await lessonInProgress(child._id);
  const weeklyErrors =
    weekdayOf(day) === config.weekStartsOn ? await weeklyRepeatedErrors(child, day, timeZone) : [];
  const plan = planDay({
    date: day,
    ageBand: child.ageBand,
    weekStartsOn: config.weekStartsOn,
    profile: {
      lastAyah: profile?.lastAyah ?? null,
      repeatedErrors: weeklyErrors,
    },
    lessonInProgress: resume,
    arabicLevel: await arabicStage(child),
    ayat: await ayatFor(child, profile?.lastAyah),
  });

  try {
    const saved = await DailyPlan.create({
      familyId: child.familyId,
      childId: child._id,
      timeZone,
      ...plan,
    });
    return saved.toObject();
  } catch (error) {
    // Made at the same moment by the job or another request
    if (error.code === 11000) return DailyPlan.findOne({ childId: child._id, date: day }).lean();
    throw error;
  }
}

/**
 * Makes today's plans for every active child who has none yet, and returns how many were made.
 * Only active children: no plan for a child without consent.
 */
export async function makeDailyPlans({ now = new Date(), timeZone = settings.timeZone } = {}) {
  const date = dayOf(now, timeZone);
  const planned = await DailyPlan.distinct("childId", { date });
  const children = await Child.find({ status: "active", _id: { $nin: planned } });

  let made = 0;
  for (const child of children) {
    try {
      await planFor(child, { date, timeZone });
      made += 1;
    } catch (error) {
      // One child's problem must not stop the others. Ids only in the log.
      console.error(`Daily plan failed for child ${child._id}: ${error.message}`);
    }
  }
  return made;
}

async function runSafely() {
  try {
    await makeDailyPlans();
  } catch (error) {
    console.error(`Daily plans failed: ${error.message}`);
  }
}

// Now, and then every hour: today's plans are ready soon after midnight, and a run missed while
// the API was down is made up. A plan that exists is never made twice.
export function startDailyPlans() {
  runSafely();
  setInterval(runSafely, HOUR_MS).unref();
}
