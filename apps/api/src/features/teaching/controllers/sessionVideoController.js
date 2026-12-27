import { createHmac } from "node:crypto";
import jwt from "jsonwebtoken";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupRecording from "../models/GroupRecording.js";
import GroupSession from "../models/GroupSession.js";
import SessionRecording from "../models/SessionRecording.js";
import User from "../../accounts/models/User.js";
import config from "../../../shared/settings/env.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { seatedIn } from "../services/groupSeats.js";
import { SUBMITTED } from "../services/sessionDrafts.js";
import { myActiveChild } from "../services/bookableTeachers.js";
import { sessionVideos, notFound, lessonOf } from "./sessionRecordingController.js";

// The links are signed with a key of their own, made from the login secret, and say what they are
// for, so no other token can be used as one
const LINK_SECRET = createHmac("sha256", config.jwtSecret).update("session-video-links").digest();

const AUDIENCE = "session-video";

/**
 * Answers with a link to watch a video with this child in it. `video` names it: `recordingId`, or
 * `groupRecordingId`.
 */
export async function sendVideoLink(req, res, child, video) {
  // Written down once per viewing, not for every piece the player asks for (SEC-007)
  await recordAudit({
    actor: req.user,
    action: "child.data_accessed",
    target: { type: "Child", id: child._id },
    meta: { reason: "session recording" },
  });
  sendLink(req, res, { ...video, childId: String(child._id) });
}

/** The answer with the token `playSessionRecording` takes, for the person who is signed in. */
function sendLink(req, res, permission) {
  const token = jwt.sign({ ...permission, userId: String(req.user._id) }, LINK_SECRET, {
    algorithm: "HS256",
    audience: AUDIENCE,
    expiresIn: config.sessionVideoLinkSeconds,
  });
  res.status(201).json({
    status: "success",
    token,
    expiresInSeconds: config.sessionVideoLinkSeconds,
  });
}

/** POST /children/:id/bookings/:bookingId/lessons/:date/recording-link: for the child's parent. */
export async function createLessonRecordingLink(req, res) {
  if (!sessionVideos) throw notFound();
  const child = await myActiveChild(req);
  const { bookingId, date } = lessonOf(req);
  const recording = await SessionRecording.findOne({
    bookingId: { $eq: bookingId },
    date,
    childId: child._id,
    expiresAt: { $gt: new Date() },
    ...SUBMITTED,
  }).lean();
  if (!recording) throw notFound();

  await sendVideoLink(req, res, child, { recordingId: String(recording._id) });
}

/** Answers a platform admin with a link to one of the `adminRecordings`. The caller audits it. */
export const sendAdminVideoLink = (req, res, video) =>
  sendLink(req, res, { ...video, admin: true });

/** The video of an admin's link, if they are still an admin and it can still be watched. */
async function allowedForAdmin({ userId, recordingId, groupRecordingId }) {
  if (!(await User.exists({ _id: userId, role: "platform_admin", status: "active" }))) return null;
  const Model = groupRecordingId ? GroupRecording : SessionRecording;
  const recording = await Model.findOne({
    _id: groupRecordingId ?? recordingId,
    expiresAt: { $gt: new Date() },
  })
    .select("+storageKey")
    .lean();
  if (!recording || groupRecordingId) return recording;
  return (await Child.exists({ _id: recording.childId, status: "active" })) ? recording : null;
}

/** The group video, if this family's child is active and was in the session. */
async function allowedGroupRecording({ groupRecordingId, childId }, family) {
  const child = await Child.exists({ _id: childId, familyId: family._id, status: "active" });
  const recording =
    child &&
    (await GroupRecording.findOne({
      _id: groupRecordingId,
      expiresAt: { $gt: new Date() },
      ...SUBMITTED,
    })
      .select("+storageKey")
      .lean());
  const session = recording && (await GroupSession.findById(recording.sessionId).lean());
  if (!session) return null;
  return (await GroupEnrollment.exists({ ...seatedIn(session), childId })) ? recording : null;
}

/** The video a link is for, if this person may STILL watch it: checked again on every request. */
async function allowedRecording(token) {
  let permission;
  try {
    permission = jwt.verify(String(token ?? ""), LINK_SECRET, {
      algorithms: ["HS256"],
      audience: AUDIENCE,
    });
  } catch {
    return null;
  }
  if (permission.admin) return allowedForAdmin(permission);
  const user = await User.findOne({ _id: permission.userId, role: "parent", status: "active" });
  if (!user) return null;
  const family = await Family.findOne({ parentId: user._id, status: "active" }).lean();
  if (!family) return null;
  if (permission.groupRecordingId) return allowedGroupRecording(permission, family);
  const recording = await SessionRecording.findOne({
    _id: permission.recordingId,
    familyId: family._id,
    expiresAt: { $gt: new Date() },
    ...SUBMITTED,
  })
    .select("+storageKey")
    .lean();
  if (!recording) return null;
  const active = await Child.exists({ _id: recording.childId, status: "active" });
  return active ? recording : null;
}

/** The byte range the player asks for ("bytes=0-" ...), or null for all of it. */
function rangeOf(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header ?? ""));
  if (!match || (!match[1] && !match[2])) return null;
  let start;
  let end;
  if (!match[1]) {
    start = Math.max(0, size - Number(match[2]));
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  }
  return start <= end && start < size ? { start, end } : "unsatisfiable";
}

/** Waits until the player can take more, or is gone: then "drain" never comes. */
const readyForMore = (res) =>
  new Promise((resolve) => {
    const done = () => {
      res.off("drain", done);
      res.off("close", done);
      resolve();
    };
    res.on("drain", done);
    res.on("close", done);
  });

/** GET /session-videos?token=... No login: the link is the permission. */
export async function playSessionRecording(req, res) {
  if (!sessionVideos) throw notFound();
  const recording = await allowedRecording(req.query.token);
  if (!recording) throw new AppError(404, "This link is not valid or has expired");

  const video = await sessionVideos.open(recording.storageKey);
  if (!video) throw notFound();
  try {
    const range = rangeOf(req.headers.range, video.size);
    if (range === "unsatisfiable") {
      res.status(416).set("Content-Range", `bytes */${video.size}`).end();
      return;
    }
    const { start, end } = range ?? { start: 0, end: video.size - 1 };
    // The web app has another address than the API. Helmet would stop its player otherwise.
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    res.set("Content-Type", recording.contentType);
    res.set("Accept-Ranges", "bytes");
    res.set("Content-Length", String(end - start + 1));
    if (range) {
      res.status(206).set("Content-Range", `bytes ${start}-${end}/${video.size}`);
    }
    for await (const bytes of video.range(start, end)) {
      if (res.destroyed) break;
      if (!res.write(bytes)) await readyForMore(res);
    }
    res.end();
  } catch (error) {
    // A changed file is never played; the headers may be gone already
    console.error(`Session video ${recording._id} could not be played: ${error.message}`);
    if (!res.headersSent) throw notFound();
    res.destroy();
  } finally {
    await video.close();
  }
}
