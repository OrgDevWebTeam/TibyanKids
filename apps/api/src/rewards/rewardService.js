// Gives a child their rewards (FR-GAM-001). The rewards are found by looking at what the child has
// really finished, as saved in the database, and never at what a request says. So a missed reward is
// found again the next time, and what was done before this feature counts too.
import { settings } from "../config/platformSettings.js";
import FaithAttempt from "../Models/FaithAttempt.js";
import ArabicAttempt from "../Models/ArabicAttempt.js";
import Assessment from "../Models/Assessment.js";
import ParentObservation from "../Models/ParentObservation.js";
import Progress from "../Models/Progress.js";
import QuranAttempt from "../Models/QuranAttempt.js";
import QuranSession from "../Models/QuranSession.js";
import TaskAssignment from "../Models/TaskAssignment.js";
import RewardEvent from "../Models/RewardEvent.js";
import { dayOf } from "../summaries/days.js";
import { OBSERVATION_RESULT } from "../tasks/familyLoopRules.js";
import { childLevel } from "../learner/childLevel.js";
import { stageDays } from "../arabic/arabicPlan.js";
import { ARABIC_STAGES_IN_ORDER } from "../arabic/arabicDay.js";
import {
  REWARD_RULES,
  STREAK_SOURCES,
  arabicDaysDone,
  rewardsView,
  streakFor,
  totalXp,
} from "./rewardRules.js";

// After an activity only the last minutes are read. GET /rewards reads everything.
const JUST_NOW_MS = 10 * 60 * 1000;

const familyDay = (instant) => dayOf(instant, settings.timeZone);

/** The first task finished on each family day, as one task_done fact a day. */
function tasksDone(instants) {
  const first = new Map();
  for (const at of instants) {
    const day = familyDay(at);
    if (!first.has(day) || at < first.get(day)) first.set(day, at);
  }
  return [...first].map(([day, at]) => ({ source: "task_done", key: day, at }));
}

/**
 * The items of each Arabic stage's shortest planned day, the last day left out (it is often what is
 * left over): a calendar day that finishes as many is done.
 */
async function shortestDays() {
  const needed = {};
  for (const stage of ARABIC_STAGES_IN_ORDER) {
    const days = await stageDays(stage);
    const full = days.length > 1 ? days.slice(0, -1) : days;
    needed[stage] = Math.min(...full.map((codes) => codes.length));
  }
  return needed;
}

/** Everything the child finished since then, as { source, key, at }. */
async function finishedSince(childId, since) {
  const after = { $gte: since };
  const dayOfField = (field) => ({
    $dateToString: { date: field, format: "%Y-%m-%d", timezone: settings.timeZone },
  });

  const [
    faith,
    sessions,
    ayat,
    activities,
    observations,
    placements,
    arabic,
    rightAyat,
    arabicDays,
  ] = await Promise.all([
    FaithAttempt.aggregate([
      { $match: { childId, correct: true, createdAt: after } },
      {
        $group: {
          _id: { code: "$code", planet: { $ifNull: ["$planet", "faith"] } },
          at: { $min: "$createdAt" },
        },
      },
    ]),
    QuranSession.find({ childId, status: "completed", endedAt: after })
      .select("surah endedAt")
      .lean(),
    // Only what a session counted: a recording sent outside one earns nothing
    QuranSession.aggregate([
      { $match: { childId, "tries.at": after } },
      { $unwind: "$tries" },
      { $match: { "tries.decision": "accepted", "tries.at": after } },
      {
        $group: {
          _id: { surah: "$surah", ayah: "$tries.ayah" },
          at: { $min: "$tries.at" },
        },
      },
    ]),
    // Every finished lesson or story. Question lessons earn per question, so not as an activity.
    Progress.find({ childId, status: "completed", completedAt: after })
      .select("completedAt faithLesson")
      .lean(),
    // "Not observed" earns nothing, and is not held against the child
    ParentObservation.find({
      childId,
      status: { $in: Object.keys(OBSERVATION_RESULT) },
      createdAt: after,
    })
      .select("assignmentId createdAt")
      .lean(),
    Assessment.find({
      childId,
      kind: "baseline",
      status: "completed",
      completedAt: after,
    })
      .select("domain completedAt")
      .lean(),
    ArabicAttempt.aggregate([
      { $match: { childId, correct: true, createdAt: after } },
      {
        $group: {
          _id: { stage: "$stage", itemCode: "$itemCode" },
          at: { $min: "$createdAt" },
        },
      },
    ]),
    // The day's ayah task is done once an ayah is accepted (the teacher's decision wins)
    QuranAttempt.aggregate([
      { $match: { childId, createdAt: after } },
      {
        $match: {
          $expr: { $eq: [{ $ifNull: ["$teacherDecision", "$result.decision"] }, "accepted"] },
        },
      },
      { $group: { _id: dayOfField("$createdAt"), at: { $min: "$createdAt" } } },
    ]),
    // Each item tried in a day: right once, or tried enough, finishes it (src/arabic/arabicDay.js)
    ArabicAttempt.aggregate([
      { $match: { childId, createdAt: after } },
      {
        $group: {
          _id: { day: dayOfField("$createdAt"), stage: "$stage", itemCode: "$itemCode" },
          accepted: { $max: "$correct" },
          tries: { $sum: 1 },
          at: { $max: "$createdAt" },
        },
      },
    ]),
  ]);

  const assignments = await TaskAssignment.find({
    childId,
    _id: { $in: observations.map((o) => o.assignmentId) },
  })
    .select("assignedAt")
    .lean();
  const assignedById = new Map(assignments.map((a) => [String(a._id), a.assignedAt]));

  return [
    ...sessions.map((s) => ({
      source: "quran_session",
      // Reciting a surah again is good on another day, but not for XP twice on the same day
      key: `${s.surah}:${familyDay(s.endedAt)}`,
      at: s.endedAt,
    })),
    ...faith.map(({ _id, at }) => ({ source: _id.planet + "_question", key: _id.code, at })),
    ...activities
      .filter((a) => !a.faithLesson)
      .map((a) => ({ source: "activity", key: a._id, at: a.completedAt })),
    ...ayat.map(({ _id, at }) => ({ source: "quran_ayah", key: `${_id.surah}:${_id.ayah}`, at })),
    ...observations.map((o) => {
      const assignedAt = assignedById.get(String(o.assignmentId));
      const late = assignedAt && familyDay(assignedAt) < familyDay(o.createdAt);
      return {
        source: "family_task",
        key: o.assignmentId,
        at: o.createdAt,
        points: late ? REWARD_RULES.LATE_FAMILY_TASK_XP : REWARD_RULES.POINTS.family_task,
      };
    }),
    ...placements.map((p) => ({ source: "placement", key: p.domain, at: p.completedAt })),
    ...arabic.map(({ _id, at }) => ({
      source: "arabic_item",
      key: `${_id.stage}:${_id.itemCode}`,
      at,
    })),
    ...tasksDone([
      ...sessions.map((s) => s.endedAt),
      ...activities.map((a) => a.completedAt),
      ...observations.map((o) => o.createdAt),
      ...rightAyat.map((day) => day.at),
      ...arabicDaysDone(arabicDays, await shortestDays()),
    ]),
  ].map((fact) => ({ ...fact, key: `${fact.source}:${fact.key}` }));
}

/** The key of the reward for one ayah, for rewardJustNow. */
export const ayahRewardKey = (surah, ayah) => `quran_ayah:${surah}:${ayah}`;

/** Saves the rewards that are not saved yet. Gives back the ones this call saved. */
async function saveRewards(child, since, onlyKey) {
  // Nothing new is written about a child who is not active (no consent)
  if (child.status !== "active") return [];

  const facts = await finishedSince(child._id, since);
  // task_done gives no XP, so it is saved beside the one reward asked for: it may light the streak
  const finished = onlyKey
    ? facts.filter((fact) => fact.key === onlyKey || fact.source === "task_done")
    : facts;
  const known = await RewardEvent.find({
    childId: child._id,
    key: { $in: finished.map((fact) => fact.key) },
  }).distinct("key");
  const missing = finished.filter((fact) => !known.includes(fact.key));

  const saved = [];
  for (const { source, key, at, points } of missing) {
    try {
      saved.push(
        await RewardEvent.create({
          familyId: child.familyId,
          childId: child._id,
          source,
          key,
          points: points ?? REWARD_RULES.POINTS[source],
          day: familyDay(at),
          occurredAt: at,
        }),
      );
    } catch (error) {
      // Another request saved it at the same moment
      if (error.code !== 11000) throw error;
    }
  }
  return saved;
}

/** The points of each day with a reward, as a Map. */
async function pointsByDay(childId) {
  const days = await RewardEvent.aggregate([
    { $match: { childId } },
    { $group: { _id: "$day", points: { $sum: "$points" } } },
  ]);
  return new Map(days.map(({ _id, points }) => [_id, points]));
}

/** The days with a task done, as a Set: the streak's days. */
async function taskDaysOf(childId) {
  return new Set(await RewardEvent.distinct("day", { childId, source: { $in: STREAK_SOURCES } }));
}

/** The child's rewards for the screen, after looking for any that are missing. */
export async function getRewards(child) {
  await saveRewards(child, new Date(0));
  const [days, taskDays, level] = await Promise.all([
    pointsByDay(child._id),
    taskDaysOf(child._id),
    childLevel(child),
  ]);
  return rewardsView(days, familyDay(new Date()), { taskDays, level });
}

/**
 * Called right after a child finished something: what it earned, for "+20 XP" on the screen. It never
 * throws: the activity is saved already, so a problem here gives null and the reward comes later.
 */
export async function rewardJustNow(child, onlyKey) {
  try {
    const saved = await saveRewards(child, new Date(Date.now() - JUST_NOW_MS), onlyKey);
    const [days, taskDays, level] = await Promise.all([
      pointsByDay(child._id),
      taskDaysOf(child._id),
      childLevel(child),
    ]);
    const now = totalXp(days);

    // The same days without what was just saved: the limit of the day may have taken a part of it
    const earlier = new Map(days);
    for (const { day, points } of saved) earlier.set(day, earlier.get(day) - points);
    const before = totalXp(earlier);

    return {
      xp: now - before,
      totalXp: now,
      // The child's level, and whether this finished the one before (src/learner/childLevel.js)
      level: level.name,
      levelUp: level.from !== undefined,
      levelXp: { xp: level.xp, xpNeeded: level.xpNeeded },
      streak: streakFor(taskDays, familyDay(new Date())).current,
    };
  } catch (error) {
    // Ids only in the log
    console.error(`Rewards failed for child ${child._id}: ${error.message}`);
    return null;
  }
}
