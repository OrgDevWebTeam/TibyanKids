// Gives a child their rewards (FR-GAM-001). The rewards are found by looking at what the child has
// really finished, as saved in the database, and never at what a request says. So a missed reward is
// found again the next time, and what was done before this feature counts too.
import { settings } from "../../../shared/settings/platformSettings.js";
import FaithAttempt from "../../content/models/FaithAttempt.js";
import ArabicAttempt from "../../arabic/models/ArabicAttempt.js";
import Assessment from "../../placement/models/Assessment.js";
import ParentObservation from "../../children/models/ParentObservation.js";
import Progress from "../models/Progress.js";
import QuranSession from "../../quran/models/QuranSession.js";
import TaskAssignment from "../../tasks/models/TaskAssignment.js";
import RewardEvent from "../models/RewardEvent.js";
import { dayOf } from "../../../shared/days.js";
import { OBSERVATION_RESULT } from "../../tasks/services/familyLoopRules.js";
import { childLevel } from "./childLevel.js";
import { refreshTasks } from "../../tasks/services/scheduledTasks.js";
import { taskDays } from "../../tasks/services/taskDays.js";
import { REWARD_RULES, STREAK_SOURCE, rewardsView, streakFor, totalXp } from "./rewardRules.js";

// After an activity only the last minutes are read. GET /rewards reads everything.
const JUST_NOW_MS = 10 * 60 * 1000;

const familyDay = (instant) => dayOf(instant, settings.timeZone);

/** What the child finished since then, from each collection. */
async function readFinished(childId, since) {
  const after = { $gte: since };
  const [faith, sessions, ayat, activities, observations, placements, arabic] = await Promise.all([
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
  ]);
  return { faith, sessions, ayat, activities, observations, placements, arabic };
}

/** The observed family tasks as facts; one done after its own day earns less. */
async function taskFacts(childId, observations) {
  const assignments = await TaskAssignment.find({
    childId,
    _id: { $in: observations.map((o) => o.assignmentId) },
  })
    .select("assignedAt")
    .lean();
  const assignedById = new Map(assignments.map((a) => [String(a._id), a.assignedAt]));
  return observations.map((o) => {
    const assignedAt = assignedById.get(String(o.assignmentId));
    const late = assignedAt && familyDay(assignedAt) < familyDay(o.createdAt);
    return {
      source: "family_task",
      key: o.assignmentId,
      at: o.createdAt,
      points: late ? REWARD_RULES.LATE_FAMILY_TASK_XP : REWARD_RULES.POINTS.family_task,
    };
  });
}

/** Everything the child finished since then, as { source, key, at }. */
async function finishedSince(childId, since) {
  const found = await readFinished(childId, since);
  const facts = [
    // Reciting a surah again is good on another day, but not for XP twice on the same day
    ...found.sessions.map((s) => ({
      source: "quran_session",
      key: `${s.surah}:${familyDay(s.endedAt)}`,
      at: s.endedAt,
    })),
    ...found.faith.map(({ _id, at }) => ({ source: `${_id.planet}_question`, key: _id.code, at })),
    ...found.activities
      .filter((a) => !a.faithLesson)
      .map((a) => ({ source: "activity", key: a._id, at: a.completedAt })),
    ...found.ayat.map(({ _id, at }) => ({
      source: "quran_ayah",
      key: `${_id.surah}:${_id.ayah}`,
      at,
    })),
    ...(await taskFacts(childId, found.observations)),
    ...found.placements.map((p) => ({ source: "placement", key: p.domain, at: p.completedAt })),
    ...found.arabic.map(({ _id, at }) => ({
      source: "arabic_item",
      key: `${_id.stage}:${_id.itemCode}`,
      at,
    })),
  ];
  return facts.map((fact) => ({ ...fact, key: `${fact.source}:${fact.key}` }));
}

/** The key of the reward for one ayah, for rewardJustNow. */
export const ayahRewardKey = (surah, ayah) => `quran_ayah:${surah}:${ayah}`;

/** Saves the rewards that are not saved yet. Gives back the ones this call saved. */
async function saveRewards(child, { since, done, onlyKey }) {
  // Nothing new is written about a child who is not active (no consent)
  if (child.status !== "active") return [];

  const facts = await finishedSince(child._id, since);
  // A day stays lit once it is saved, also when it gets another task later. It gives no XP, so it is
  // saved beside the one reward asked for.
  const daysDone = [...done].map(([day, at]) => ({
    source: STREAK_SOURCE,
    key: `${STREAK_SOURCE}:${day}`,
    day,
    at,
  }));
  const finished = [
    ...(onlyKey ? facts.filter((fact) => fact.key === onlyKey) : facts),
    ...daysDone,
  ];
  const known = await RewardEvent.find({
    childId: child._id,
    key: { $in: finished.map((fact) => fact.key) },
  }).distinct("key");
  const missing = finished.filter((fact) => !known.includes(fact.key));

  const saved = [];
  for (const { source, key, at, points, day } of missing) {
    try {
      saved.push(
        await RewardEvent.create({
          familyId: child.familyId,
          childId: child._id,
          source,
          key,
          points: points ?? REWARD_RULES.POINTS[source],
          day: day ?? familyDay(at),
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

/** The days lit, as a Set: the streak's days. */
async function litDays(childId) {
  return new Set(await RewardEvent.distinct("day", { childId, source: STREAK_SOURCE }));
}

/** The child's task days, once today's tasks are given and the linked ones just finished are done. */
async function tasksNow(child) {
  const now = new Date();
  const zone = await refreshTasks(child, now);
  return { today: dayOf(now, zone), ...(await taskDays(child, { zone, now })) };
}

/** The child's rewards for the screen, after looking for any that are missing. */
export async function getRewards(child) {
  const { today, done, missed } = await tasksNow(child);
  await saveRewards(child, { since: new Date(0), done });
  const [days, lit, level] = await Promise.all([
    pointsByDay(child._id),
    litDays(child._id),
    childLevel(child),
  ]);
  return rewardsView(days, today, { taskDays: lit, missed, level });
}

/**
 * Called right after a child finished something: what it earned, for "+20 XP" on the screen. It never
 * throws: the activity is saved already, so a problem here gives null and the reward comes later.
 */
export async function rewardJustNow(child, onlyKey) {
  try {
    const { today, done, missed } = await tasksNow(child);
    const since = new Date(Date.now() - JUST_NOW_MS);
    const saved = await saveRewards(child, { since, done, onlyKey });
    const [days, lit, level] = await Promise.all([
      pointsByDay(child._id),
      litDays(child._id),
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
      // The child's level, and whether this finished the one before (src/features/progress/services/childLevel.js)
      level: level.name,
      levelUp: level.from !== undefined,
      levelXp: { xp: level.xp, xpNeeded: level.xpNeeded },
      streak: streakFor(lit, today, missed).current,
    };
  } catch (error) {
    // Ids only in the log
    console.error(`Rewards failed for child ${child._id}: ${error.message}`);
    return null;
  }
}
