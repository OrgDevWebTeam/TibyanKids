// Listening to the recording of a recitation (SEC-003). For now only the child's parent may.
import AudioRecording from "../Models/AudioRecording.js";
import Child from "../Models/Child.js";
import Family from "../Models/Family.js";
import User from "../Models/User.js";
import config from "../config/env.js";
import AppError from "../utils/AppError.js";
import { recordAudit } from "../utils/audit.js";
import { audioStorage, audioTokens } from "../utils/childRecordings.js";
import { findMyChild } from "../utils/findMyChild.js";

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

// The recording a token is for, if this user may STILL listen to it. A token cannot be cancelled,
// so everything is checked again here.
async function findAllowedRecording({ recordingId, userId }) {
  const user = await User.findOne({ _id: userId, role: "parent", status: "active" });
  if (!user) return null;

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

  // Before sending: if this fails, nobody listens without being written down (SEC-007)
  await recordAudit({
    actor: user,
    action: "child.data_accessed",
    target: { type: "Child", id: recording.childId },
    meta: { reason: "recitation recording" },
  });

  // The web app has another address than the API. Helmet would stop its player from loading this.
  res.set("Cross-Origin-Resource-Policy", "cross-origin");
  res.set("Content-Type", recording.contentType);
  res.send(audio);
}
