// POST /api/v1/children/:id/recitation-attempts: one recorded ayah of a child. Owner: Qussai.
//
// The fields are checked first by validate(recitationAttemptSchema) in the route. Then:
//   1. The child belongs to this family, is active, and has active consent
//   2. An audio file is there
//   3. The same clientAttemptId again returns the saved attempt (VAL-010), or 409 for another ayah
//   4. The AI service checks the recording (src/shared/clients/aiClient.js)
//   5. Then one of:
//      - unreadable audio, or a quality-gate rejection: the child records again, nothing is saved
//        (not an attempt, VAL-014). With a sessionId, the session counts it as an unclear try
//        (the retry limit) and the answer carries the session
//      - a result, or the fallback "uncertain" result when the AI failed: saved and returned.
//        The child is never stuck because the AI is down or slow (FR-QUR-006)
import mongoose from "mongoose";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import QuranAttempt from "../models/QuranAttempt.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { keepRecording } from "../../../shared/storage/childRecordings.js";
import { refreshLearnerProfile } from "../../progress/services/learnerProfile.js";
import { rewardJustNow } from "../../progress/services/rewardService.js";
import { countUnclearTry } from "./quranSessionController.js";

// The attempt a child already saved under this id. The id comes from the request, so it is turned
// into text and compared as a value only, never read as a query operator.
const attemptOf = (childId, clientAttemptId) => ({
  childId,
  clientAttemptId: { $eq: String(clientAttemptId) },
});

/**
 * The "record again" answer, with the session when it counted this unclear recording, and the
 * surah's reward when that was the last try of its last ayah.
 */
async function recordAgain(res, httpStatus, child, body, reason) {
  const session = body.sessionId
    ? await countUnclearTry(child._id, body.sessionId, body, reason)
    : null;
  return res.status(httpStatus).json({
    status: "record_again",
    reason,
    ...(session ? { session } : {}),
    ...(session?.status === "completed" ? { reward: await rewardJustNow(child) } : {}),
  });
}

// True when a saved attempt is for the same ayah and level as this upload
function sameRecording(attempt, { surah, ayah, level }) {
  return attempt.surah === surah && attempt.ayah === ayah && attempt.level === level;
}

export async function createRecitationAttempt(req, res) {
  // 1. The child
  const child = await findMyChild(req);
  if (!child) {
    return res.status(404).json({ status: "fail", message: "Child not found" });
  }
  // A child's voice is highly sensitive: no audio is accepted without active consent
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id))) {
    return res.status(403).json({ status: "fail", message: "Active consent is required" });
  }

  // 2. The audio
  const file = req.file;
  if (!file || file.size === 0 || !file.mimetype.startsWith("audio/")) {
    return invalidInput(res, [{ path: ["audio"], message: "An audio file is required" }]);
  }
  const { clientAttemptId, surah, ayah, level } = req.body;

  // 3. A repeated upload of the same recording
  const saved = await QuranAttempt.findOne(attemptOf(child._id, clientAttemptId));
  if (saved && !sameRecording(saved, req.body)) {
    return res
      .status(409)
      .json({ status: "fail", message: "clientAttemptId already used for another ayah" });
  }
  if (saved) {
    return res.status(200).json({ status: "success", attempt: saved });
  }

  // 4. The AI service. The attempt's own id is the attemptId it sees: no child or family id
  const attemptId = new mongoose.Types.ObjectId();
  const outcome = await req.app.locals.aiClient.analyzeRecitation({
    attemptId: attemptId.toString(),
    surah,
    ayah,
    level,
    audio: { buffer: file.buffer, mimeType: file.mimetype },
  });

  // 5. Record again: not an attempt, nothing saved but the unclear try in the session
  if (outcome.kind === "record_again") {
    return recordAgain(res, 422, child, req.body, outcome.code);
  }
  if (outcome.result.quality !== "ok") {
    return recordAgain(res, 200, child, req.body, outcome.result.quality);
  }

  if (outcome.kind === "fallback") {
    // Ids and the reason only: never audio or child data in logs
    console.warn(
      `AI service failed (${outcome.failure}) for attempt ${attemptId}: saved as uncertain`,
    );
  }

  // The result without its attemptId: that is the attempt's own _id
  const { model, modelVersion, decision, quality, findings, processingMs } = outcome.result;
  const result = { model, modelVersion, decision, quality, findings, processingMs };
  try {
    const attempt = await QuranAttempt.create({
      _id: attemptId,
      familyId: req.family._id,
      childId: child._id,
      clientAttemptId,
      surah,
      ayah,
      level,
      result,
      audio: { contentType: file.mimetype, bytes: file.size },
      aiFailure: outcome.kind === "fallback" ? outcome.failure : null,
    });

    // Only when recordings are kept (AUDIO_RETENTION_DAYS). It never throws.
    await keepRecording(attempt, file);
    // The learner profile (BE-03) learns from every saved attempt. It never throws.
    await refreshLearnerProfile(child._id);

    return res.status(201).json({ status: "success", attempt });
  } catch (error) {
    // The same recording arrived twice at the same time: the first one was saved
    if (error.code === 11000) {
      const first = await QuranAttempt.findOne(attemptOf(child._id, clientAttemptId));
      return res.status(200).json({ status: "success", attempt: first });
    }
    throw error;
  }
}
