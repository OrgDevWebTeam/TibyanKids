// Listening to the recording of a recitation (SEC-003): the child's parent, and, when
// TEACHER_RECORDING_ACCESS is on, the teacher who reviews it (FR-QUR-006, reviewTeacher.js).
import mongoose from "mongoose";
import AudioRecording from "../models/AudioRecording.js";
import TeacherNote from "../../teaching/models/TeacherNote.js";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import User from "../../accounts/models/User.js";
import config from "../../../shared/settings/env.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { PLAYABLE_VOICE, VOICE_FILE, sendVoice } from "../../../shared/storage/voiceFiles.js";
import { audioStorage, audioTokens, sha256Of } from "../../../shared/storage/childRecordings.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { reviewAccess } from "../../teaching/services/reviewTeacher.js";

// The same answer for every reason, so it gives nothing away
const notFound = () => new AppError(404, "Recording not found");

// A recording past its delete date is never played, even if it is not deleted yet
const notExpired = () => ({ expiresAt: { $gt: new Date() } });

// POST /children/:id/recitation-attempts/:attemptId/recording-link
export async function createRecordingLink(req, res) {
  if (!audioTokens) throw notFound();

  const child = await findMyChild(req);
  if (!child || child.status !== "active") throw notFound();

  const recording = await AudioRecording.findOne({
    attemptId: req.params.attemptId,
    childId: child._id,
    ...notExpired(),
  });
  if (!recording) throw notFound();

  const token = audioTokens.create({ recordingId: recording._id, userId: req.user._id });
  res.status(201).json({ status: "success", token, expiresInSeconds: config.audioLinkSeconds });
}

/**
 * GET /children/:id/recitation-attempts/:attemptId/review-voice: what the teacher said about this
 * recording, with the normal login. There is no link that works without one.
 */
export async function playReviewVoice(req, res) {
  const child = await findMyChild(req);
  if (!child || child.status !== "active" || !mongoose.isValidObjectId(req.params.attemptId)) {
    throw new AppError(404, "Voice message not found");
  }
  const note = await TeacherNote.findOne({
    childId: child._id,
    attemptId: new mongoose.Types.ObjectId(String(req.params.attemptId)),
    status: "closed",
    ...PLAYABLE_VOICE(),
  }).select(VOICE_FILE);
  await sendVoice(res, note);
}

// The recording a token is for, if this user may STILL listen to it. A token cannot be cancelled,
// so everything is checked again here.
async function findAllowedRecording({ recordingId, userId }) {
  const user = await User.findOne({
    _id: userId,
    role: { $in: config.teacherRecordingAccess ? ["parent", "teacher"] : ["parent"] },
    status: "active",
  });
  if (!user) return null;

  if (user.role === "teacher") {
    const recording = await AudioRecording.findOne({
      _id: { $eq: String(recordingId) },
      ...notExpired(),
    }).select("+storageKey");
    const note = recording && (await TeacherNote.findOne({ attemptId: recording.attemptId }));
    // Still theirs to review, the child with consent and the family active (Gate 2)
    const allowed = note && (await reviewAccess(user._id, note));
    return allowed ? { user, recording } : null;
  }

  const family = await Family.findOne({ parentId: user._id, status: "active" });
  if (!family) return null;

  const recording = await AudioRecording.findOne({
    _id: recordingId,
    familyId: family._id,
    ...notExpired(),
  }).select("+storageKey");
  if (!recording) return null;

  const childIsActive = await Child.exists({ _id: recording.childId, status: "active" });
  return childIsActive ? { user, recording } : null;
}

// GET /recordings?token=... No login: the token is the permission
export async function playRecording(req, res) {
  if (!audioTokens) throw notFound();

  const permission = audioTokens.check(req.query.token);
  if (!permission) throw new AppError(401, "This link is not valid or has expired");

  const allowed = await findAllowedRecording(permission);
  if (!allowed) throw notFound();
  const { user, recording } = allowed;

  const audio = await audioStorage.read(recording.storageKey);
  if (!audio) throw notFound();
  // A damaged or replaced file is never played (the checksum saved with it)
  if (recording.sha256 && sha256Of(audio) !== recording.sha256) {
    console.error(`Recording ${recording._id} does not match its checksum`);
    throw notFound();
  }

  // Before sending: if this fails, nobody listens without being written down (SEC-007)
  await recordAudit({
    actor: user,
    action: "child.data_accessed",
    target: { type: "Child", id: recording.childId },
    meta: {
      reason:
        user.role === "teacher" ? "recitation recording, teacher review" : "recitation recording",
    },
  });

  // The web app has another address than the API. Helmet would stop its player from loading this.
  res.set("Cross-Origin-Resource-Policy", "cross-origin");
  res.set("Content-Type", recording.contentType);
  res.send(audio);
}
