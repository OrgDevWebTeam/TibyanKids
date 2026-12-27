// The video of a group session: its teacher uploads it once the session is over, and the parents of
// the children who had a seat can watch it, as for a one-to-one session
// (sessionRecordingController.js, which also plays it and deletes it when it expires).
import mongoose from "mongoose";
import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupRecording from "../models/GroupRecording.js";
import GroupSession from "../models/GroupSession.js";
import AppError from "../../../shared/AppError.js";
import { seatedIn } from "../services/groupSeats.js";
import { SUBMITTED } from "../services/sessionDrafts.js";
import { myActiveChild } from "../services/bookableTeachers.js";
import {
  refuseSubmitted,
  removeVideo,
  replaceVideo,
  sessionVideos,
  showRecording,
} from "./sessionRecordingController.js";
import { sendVideoLink } from "./sessionVideoController.js";

/** The session's id from the address, or 404. */
const sessionId = (req) => {
  if (!mongoose.isValidObjectId(req.params.sessionId)) throw new AppError(404, "Session not found");
  return { $eq: String(req.params.sessionId) };
};

/** The teacher's own session, once it is over. */
export async function myPastSession(req) {
  const session = await GroupSession.findOne({
    _id: sessionId(req),
    teacherId: req.user._id,
    status: "active",
  }).lean();
  if (!session) throw new AppError(404, "Session not found");
  if (session.endsAt > new Date()) {
    throw new AppError(409, "A recording is for a session that is over");
  }
  return session;
}

/** Before the upload is read, as checkLessonForUpload. */
export async function checkGroupForUpload(req, res, next) {
  if (!sessionVideos) throw new AppError(503, "Session recordings are not set up on this server");
  req.groupSession = await myPastSession(req);
  await refuseSubmitted(GroupRecording, { sessionId: req.groupSession._id });
  next();
}

/** PUT /teacher/group-sessions/:sessionId/recording (multipart, the video in "video") */
export async function uploadGroupRecording(req, res) {
  const session = req.groupSession;
  const recording = await replaceVideo(
    GroupRecording,
    { sessionId: session._id },
    { teacherId: session.teacherId },
    req.file,
    req.videoPath,
  );
  await GroupSession.updateOne({ _id: session._id }, { $set: { recordedAt: new Date() } });
  res.status(200).json({ status: "success", recording: showRecording(recording) });
}

/** DELETE /teacher/group-sessions/:sessionId/recording: the session needs a recording again. */
export async function deleteGroupRecording(req, res) {
  const session = await myPastSession(req);
  const removed = await removeVideo(GroupRecording, { sessionId: session._id });
  if (!removed) throw new AppError(404, "Recording not found");
  await GroupSession.updateOne({ _id: session._id }, { $set: { recordedAt: null } });
  res.status(204).end();
}

/** The videos of these sessions that are still kept, by session id. `only` as in recordedLessons. */
export async function groupRecordings(sessionIds, only = {}) {
  const recordings = await GroupRecording.find({
    ...only,
    sessionId: { $in: sessionIds },
    expiresAt: { $gt: new Date() },
  }).lean();
  return new Map(recordings.map((item) => [String(item.sessionId), item]));
}

/** POST /children/:id/group-sessions/:sessionId/recording-link: for a parent whose child was in it. */
export async function createGroupRecordingLink(req, res) {
  const missing = () => new AppError(404, "Recording not found");
  if (!sessionVideos) throw missing();
  const child = await myActiveChild(req);
  const session = await GroupSession.findOne({ _id: sessionId(req), status: "active" }).lean();
  const seated =
    session && (await GroupEnrollment.exists({ ...seatedIn(session), childId: child._id }));
  const recording =
    seated && (await groupRecordings([session._id], SUBMITTED)).get(String(session._id));
  if (!recording) throw missing();
  await sendVideoLink(req, res, child, { groupRecordingId: String(recording._id) });
}
