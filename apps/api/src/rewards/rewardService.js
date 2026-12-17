// Gives a child their rewards (FR-GAM-001). The rewards are found by looking at what the child has
// really finished, as saved in the database, and never at what a request says. So a missed reward is
// found again the next time, and what was done before this feature counts too.
import config from "../config/env.js";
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
import { REWARD_RULES, levelFor, rewardsView, streakFor } from "./rewardRules.js";

// After an activity only the last minutes are read. GET /rewards reads everything.
const JUST_NOW_MS = 10 * 60 * 1000;

const familyDay = (instant) => dayOf(instant, config.familyTimeZone);

/** Everything the child finished since then, as { source, key, at }. */
async function finishedSince(childId, since) {
  const after = { $gte: since };
  const firstOfDay = (Model) =>
    Model.aggregate([
      { $match: { childId, createdAt: after } },
      {
        $group: {
          _id: {
            $dateToString: {
              date: "$createdAt",
              format: "%Y-%m-%d",
              timezone: config.familyTimeZone,
            },
          },
          at: { $min: "$createdAt" },
        },
      },
    ]);

  const [faith, sessions, ayat, activities, observations, placements, arabic, recitedOn, arabicOn] =
    await Promise.all([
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
      Progress.find({
        childId,
        faithLesson: { $ne: true },
        status: "completed",
        completedAt: after,
      })
        .select("completedAt")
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
      firstOfDay(QuranAttempt),
      firstOfDay(ArabicAttempt),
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
    ...activities.map((a) => ({ source: "activity", key: a._id, at: a.completedAt })),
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
    ...[...recitedOn, ...arabicOn].map(({ _id, at }) => ({ source: "practice", key: _id, at })),
  ].map((fact) => ({ ...fact, key: `${fact.source}:${fact.key}` }));
}

/** The key of the reward for one ayah, for rewardJustNow. */
export const ayahRewardKey = (surah, ayah) => `quran_ayah:${surah}:${ayah}`;

/** Saves the rewards that are not saved yet. Gives back the ones this call saved. */
async function saveRewards(child, since, onlyKey) {
  // Nothing new is written about a child who is not active (no consent)
  if (child.status !== "active") return [];

  const facts = await finishedSince(child._id, since);
  const finished = onlyKey ? facts.filter((fact) => fact.key === onlyKey) : facts;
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

/** The child's rewards for the screen, after looking for any that are missing. */
export async function getRewards(child) {
  await saveRewards(child, new Date(0));
  return rewardsView(await pointsByDay(child._id), familyDay(new Date()));
}

/**
 * Called right after a child finished something: what it earned, for "+20 XP" on the screen. It never
 * throws: the activity is saved already, so a problem here gives null and the reward comes later.
 */
export async function rewardJustNow(child, onlyKey) {
  try {
    const saved = await saveRewards(child, new Date(Date.now() - JUST_NOW_MS), onlyKey);
    const days = await pointsByDay(child._id);
    const now = levelFor(days);

    // The same days without what was just saved: the limit of the day may have taken a part of it
    const earlier = new Map(days);
    for (const { day, points } of saved) earlier.set(day, earlier.get(day) - points);
    const before = levelFor(earlier);

    return {
      xp: now.total - before.total,
      totalXp: now.total,
      level: now.number,
      levelUp: now.number > before.number,
      streak: streakFor(days, familyDay(new Date())).current,
    };
  } catch (error) {
    // Ids only in the log
    console.error(`Rewards failed for child ${child._id}: ${error.message}`);
    return null;
  }
}
