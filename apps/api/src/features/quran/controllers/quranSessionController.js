// The Quran session of a child (BE-02): start or resume, read, and count saved attempts and unclear
// recordings in it.
// The rules are in src/features/quran/services/sessionRules.js; this file reads and saves.
import { assertPlanetOpen } from "../../progress/services/planetTime.js";
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import { limitsOfFamily } from "../../billing/services/planLimits.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import QuranAttempt from "../models/QuranAttempt.js";
import QuranSession from "../models/QuranSession.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { ayahRewardKey, rewardJustNow } from "../../progress/services/rewardService.js";
import { endTimedOutSession } from "../services/quranSessions.js";
import { currentLesson, finishLesson } from "../services/childLesson.js";
import {
  afterAttempt,
  attemptProblem,
  ayatInSurah,
  deadlineFrom,
  isTimeUp,
  lastAyahOf,
  needsTeacherCheck,
  startingAyah,
  teacherAyat,
  UNCLEAR,
  unclearTryCounts,
} from "../services/sessionRules.js";

const PROBLEMS = {
  session_ended: [409, "This session has ended"],
  time_up: [409, "The time of this session is over"],
  not_found: [404, "Attempt not found"],
  already_counted: [409, "This attempt is already counted in the session"],
  wrong_ayah: [409, "This attempt is not for the ayah the session is on"],
  before_session: [409, "This attempt was made before the session started"],
};

/** The time left is not here: it is the planet's (GET /children/:id/planet-time/quran). */
export async function showSession(session) {
  const { teacherReview } = await limitsOfFamily(session.familyId);
  return {
    id: session._id,
    surah: session.surah,
    ayatInSurah: ayatInSurah(session.surah),
    firstAyah: session.firstAyah ?? 1,
    lastAyah: lastAyahOf(session),
    status: session.status,
    currentAyah: session.currentAyah,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    resumedFrom: session.resumedFrom,
    tries: session.tries.map(({ attemptId, ayah, decision, aiFailed, at }) => ({
      attemptId,
      ayah,
      decision,
      aiFailed: aiFailed ?? false,
      at,
    })),
    unclearTries: (session.unclearTries ?? []).map(({ ayah, reason, at }) => ({
      ayah,
      reason,
      at,
    })),
    // The ayat the teacher checks: the child moved on after RETRY_LIMIT tries, or the AI failed
    forTeacher: Object.values(teacherAyat(session)).flat(),
    // Whether the family's plan has a teacher for them: without one, the pet does not promise it
    teacherReview,
  };
}

async function myActiveChild(req) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id))) {
    throw new AppError(403, "Active consent is required");
  }
  return child;
}

/** The child's active session, after ending it if its time is over. */
async function activeSession(childId) {
  const session = await QuranSession.findOne({ childId, status: "active" });
  if (session && isTimeUp(session, new Date())) {
    await endTimedOutSession(session);
    return null;
  }
  return session;
}

/** POST /quran-sessions: the surah asked for is checked, but the child's lesson decides. */
export async function startSession(req, res) {
  return openSession(await myActiveChild(req), res);
}

/**
 * "Continue" (the end screen, or a Quran mission already done): the running session, or one of
 * the child's lesson.
 */
export async function continueSession(req, res) {
  const child = await myActiveChild(req);
  const running = await activeSession(child._id);
  if (running)
    return res.status(200).json({ status: "success", session: await showSession(running) });
  return openSession(child, res);
}

const PLAN_DONE_MESSAGE = "Every lesson of the plan is done: the teacher decides what comes next";

/**
 * Starts a session of the child's lesson (src/features/quran/services/childLesson.js), or gives the running one of
 * it, whatever surah was asked for: the lesson decides. 409 with `error` plan_done when every
 * lesson of the plan is done, and 409 when a session of another surah is still running.
 */
async function openSession(child, res) {
  const found = await currentLesson(child);
  if (found.none) throw new AppError(409, PLAN_DONE_MESSAGE, found.none);
  const { lesson } = found;
  const surah = lesson.surah;
  const running = await activeSession(child._id);
  if (running) {
    // Asking again gives the same session
    if (running.surah === surah) {
      return res.status(200).json({ status: "success", session: await showSession(running) });
    }
    throw new AppError(409, "Another session is still running");
  }

  // A running session goes on to its end: only a new one needs time left
  await assertPlanetOpen(child, "quran");
  // A lesson left before its end goes on where it stopped
  const previous = await QuranSession.findOne({ childId: child._id, lessonId: lesson._id })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  const startedAt = new Date();
  const currentAyah = startingAyah(previous, lesson.fromAyah, lesson.toAyah);
  const resumed = previous?.status === "incomplete" && previous.currentAyah === currentAyah;
  try {
    const session = await QuranSession.create({
      familyId: child.familyId,
      childId: child._id,
      surah,
      currentAyah,
      lessonId: lesson._id,
      firstAyah: lesson.fromAyah,
      lastAyah: lesson.toAyah,
      startedAt,
      deadlineAt: deadlineFrom(startedAt),
      resumedFrom: resumed ? previous._id : null,
    });
    res.status(201).json({ status: "success", session: await showSession(session) });
  } catch (error) {
    // Started at the same moment by another request: that one is the session
    if (error.code === 11000) {
      const first = await QuranSession.findOne({ childId: child._id, status: "active" });
      if (first?.surah === surah) {
        return res.status(200).json({ status: "success", session: await showSession(first) });
      }
      throw new AppError(409, "Another session is still running");
    }
    throw error;
  }
}

export async function getCurrentSession(req, res) {
  const child = await myActiveChild(req);
  const session = await activeSession(child._id);
  res.status(200).json({ status: "success", session: session ? await showSession(session) : null });
}

/** Counts one saved attempt (with its saved AI result) in the session. */
export async function countAttempt(req, res) {
  const child = await myActiveChild(req);
  const { sessionId } = req.params;
  if (!mongoose.isValidObjectId(sessionId)) throw new AppError(404, "Session not found");

  let session = await QuranSession.findOne({ _id: { $eq: String(sessionId) }, childId: child._id });
  if (!session) throw new AppError(404, "Session not found");
  if (session.status === "active" && isTimeUp(session, new Date())) {
    session = (await endTimedOutSession(session)).session;
  }

  const attempt = await QuranAttempt.findOne({
    _id: { $eq: String(req.body.attemptId) },
    childId: child._id,
  })
    .select("childId surah ayah result.decision result.findings aiFailure createdAt")
    .lean();
  if (!attempt) throw new AppError(404, "Attempt not found");

  const problem = attemptProblem(session, attempt, new Date());
  if (problem) {
    const [code, message] = PROBLEMS[problem];
    return res.status(code).json({ status: "fail", error: problem, message });
  }

  const decision = attempt.result.decision;
  const aiFailed = Boolean(attempt.aiFailure);
  const teacherCheck = needsTeacherCheck(attempt.result);
  const next = afterAttempt(session, decision, aiFailed);
  const now = new Date();
  // Only from the state the rules were applied to: two attempts at the same moment cannot both
  // move the session, and nothing counts once the time is over
  const updated = await QuranSession.findOneAndUpdate(
    {
      _id: session._id,
      status: "active",
      currentAyah: session.currentAyah,
      deadlineAt: { $gt: now },
      "tries.attemptId": { $ne: attempt._id },
    },
    {
      $push: {
        tries: {
          attemptId: attempt._id,
          ayah: attempt.ayah,
          decision,
          aiFailed,
          teacherCheck,
          at: now,
        },
      },
      $set: {
        status: next.status,
        currentAyah: next.currentAyah,
        ...(next.status === "completed" ? { endedAt: now } : {}),
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!updated) {
    throw new AppError(409, "The session changed meanwhile. Read it again and retry.");
  }
  if (updated.status === "completed" && updated.lessonId) await finishLesson(updated.lessonId, now);
  // The ayah's own XP first, so the surah's reward below is the surah's only
  const ayahReward =
    decision === "accepted"
      ? await rewardJustNow(child, ayahRewardKey(attempt.surah, attempt.ayah))
      : undefined;
  res.status(200).json({
    status: "success",
    decision,
    session: await showSession(updated),
    ...(ayahReward === undefined ? {} : { ayahReward }),
    ...(updated.status === "completed" ? { reward: await rewardJustNow(child) } : {}),
  });
}

/**
 * Counts an unclear recording of the child's running session (sessionId from the upload), and gives
 * back the session as the app sees it. null when it does not count: no such session, it has ended
 * or its time is over, the recording is of another ayah, or it was counted already. The upload
 * still answers "record again" then.
 */
export async function countUnclearTry(childId, sessionId, recording, reason) {
  if (!mongoose.isValidObjectId(sessionId)) return null;
  const session = await QuranSession.findOne({ _id: { $eq: String(sessionId) }, childId });
  const now = new Date();
  if (!session || !unclearTryCounts(session, recording, now)) return null;

  const next = afterAttempt(session, UNCLEAR);
  // Only from the state the rules were applied to, as in countAttempt
  const updated = await QuranSession.findOneAndUpdate(
    {
      _id: session._id,
      status: "active",
      currentAyah: session.currentAyah,
      deadlineAt: { $gt: now },
      "unclearTries.clientAttemptId": { $ne: recording.clientAttemptId },
    },
    {
      $push: {
        unclearTries: {
          ayah: session.currentAyah,
          reason,
          clientAttemptId: recording.clientAttemptId,
          at: now,
        },
      },
      $set: {
        status: next.status,
        currentAyah: next.currentAyah,
        ...(next.status === "completed" ? { endedAt: now } : {}),
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (updated?.status === "completed" && updated.lessonId) {
    await finishLesson(updated.lessonId, now);
  }
  return updated ? await showSession(updated) : null;
}
