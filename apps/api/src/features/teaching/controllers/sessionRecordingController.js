// The video of a one-to-one session (Session details · Session recording): the teacher uploads it
// once the lesson is over and submits it, and only the child's parent and the platform admins can watch it. The video of a group session
// (groupRecordingController.js) is played and deleted here too. The link to watch one works for a
// few hours (the player cannot send the login token). Kept encrypted, and deleted after
// SESSION_VIDEO_RETENTION_DAYS (deleteExpiredRecordings).
import { createHmac } from "node:crypto";
import { rm } from "node:fs/promises";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupRecording from "../models/GroupRecording.js";
import GroupSession from "../models/GroupSession.js";
import SessionRecording from "../models/SessionRecording.js";
import User from "../../accounts/models/User.js";
import config from "../../../shared/settings/env.js";
import AppError from "../../../shared/AppError.js";
import { noteAudit, recordAudit } from "../../../shared/security/audit.js";
import { createSessionVideoStorage } from "../../../shared/storage/sessionVideoStorage.js";
import { findBookedChild } from "../services/assignedChild.js";
import { seatedIn } from "../services/groupSeats.js";
import { pastLessons } from "../services/pastLessons.js";
import { DRAFT, SUBMITTED, alreadySubmitted } from "../services/sessionDrafts.js";
import { lessonDateSchema } from "../validation/teacherValidation.js";
import { myActiveChild } from "./bookingController.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// Off until a key is set: no video is ever stored unencrypted
export const sessionVideos = config.sessionVideoKey
  ? createSessionVideoStorage({ directory: config.sessionVideoDir, hexKey: config.sessionVideoKey })
  : null;

// The links are signed with a key of their own, made from the login secret, and say what they are
// for, so no other token can be used as one
const LINK_SECRET = createHmac("sha256", config.jwtSecret).update("session-video-links").digest();
const AUDIENCE = "session-video";

const notFound = () => new AppError(404, "Recording not found");

function lessonOf(req) {
  const date = lessonDateSchema.safeParse(req.params.date);
  if (!date.success || !mongoose.isValidObjectId(req.params.bookingId)) {
    throw new AppError(404, "Lesson not found");
  }
  return { bookingId: String(req.params.bookingId), date: date.data };
}

/** The teacher's lesson on that date, once it is over, with the child they may see. */
export async function myPastLesson(req) {
  const { bookingId, date } = lessonOf(req);
  // Also a weekly lesson that has ended since: this lesson was still given
  const booking = await Booking.findOne({
    _id: { $eq: bookingId },
    teacherId: req.user._id,
  }).lean();
  const found = booking && (await findBookedChild(req, booking));
  if (!found) throw new AppError(404, "Lesson not found");
  if (pastLessons(booking, { from: date, to: date }).length === 0) {
    throw new AppError(409, "This is for a lesson that is over");
  }
  return { booking, date, child: found.child };
}

/** 409 when the video `of` a session was submitted: it cannot be replaced or removed any more. */
export async function refuseSubmitted(Model, of) {
  if (await Model.exists({ ...of, ...SUBMITTED })) throw alreadySubmitted("recording");
}

/**
 * Before the upload is read: the server keeps videos, and this is the teacher's lesson and it is
 * over. So nobody can send a gigabyte for a lesson that is not theirs.
 */
export async function checkLessonForUpload(req, res, next) {
  if (!sessionVideos) throw new AppError(503, "Session recordings are not set up on this server");
  req.lesson = await myPastLesson(req);
  const { booking, date } = req.lesson;
  await refuseSubmitted(SessionRecording, { bookingId: booking._id, date });
  next();
}

/**
 * Encrypts the uploaded video into the store and keeps it as the one video `of` a session, a
 * draft until it is submitted: a new video replaces the old one. The temporary file, at `source`, is deleted, whatever happens.
 */
export async function replaceVideo(Model, of, fields, upload, source) {
  try {
    if (!upload || upload.size === 0) throw new AppError(400, "Choose a video to upload");

    const storageKey = await sessionVideos.save(source, upload.size);
    const now = new Date();
    const recording = {
      ...fields,
      storageKey,
      contentType: upload.mimetype,
      bytes: upload.size,
      expiresAt: new Date(now.getTime() + config.sessionVideoRetentionDays * DAY_MS),
      updatedAt: now,
    };
    const swap = (upsert) =>
      Model.findOneAndUpdate(
        { ...of, ...DRAFT },
        { $set: recording, ...(upsert && { $setOnInsert: { createdAt: now } }) },
        { upsert, returnDocument: "before", runValidators: true, timestamps: false },
      )
        .select("+storageKey")
        .lean();
    let previous;
    try {
      // The swap gives back the video it replaced, in one step: with two uploads at once, each
      // deletes the one before it, and no child's video is left behind without a record
      previous = await swap(true).catch(async (error) => {
        if (error.code !== 11000) throw error;
        // Another upload made it at the same moment, or it was submitted meanwhile
        const other = await swap(false);
        if (!other) throw alreadySubmitted("recording");
        return other;
      });
    } catch (error) {
      await sessionVideos.remove(storageKey);
      throw error;
    }
    if (previous) await sessionVideos.remove(previous.storageKey);
    return { ...recording, ...DRAFT };
  } finally {
    if (source) await rm(source, { force: true });
  }
}

/** Removes the video `of` a session, until it is submitted. False when there is none. */
export async function removeVideo(Model, of) {
  const recording = await Model.findOneAndDelete({ ...of, ...DRAFT })
    .select("+storageKey")
    .lean();
  if (!recording) await refuseSubmitted(Model, of);
  if (recording && sessionVideos) await sessionVideos.remove(recording.storageKey);
  return Boolean(recording);
}

/** PUT /teacher/bookings/:bookingId/lessons/:date/recording (multipart, the video in "video") */
export async function uploadLessonRecording(req, res) {
  const { booking, date } = req.lesson;
  const recording = await replaceVideo(
    SessionRecording,
    { bookingId: booking._id, date },
    { familyId: booking.familyId, childId: booking.childId, teacherId: booking.teacherId },
    req.file,
    req.videoPath,
  );
  res.status(200).json({ status: "success", recording: showRecording(recording) });
}

/** DELETE /teacher/bookings/:bookingId/lessons/:date/recording */
export async function deleteLessonRecording(req, res) {
  const { booking, date } = await myPastLesson(req);
  if (!(await removeVideo(SessionRecording, { bookingId: booking._id, date }))) throw notFound();
  res.status(204).end();
}

export const showRecording = (recording) => ({
  bytes: recording.bytes,
  contentType: recording.contentType,
  submitted: !recording.draft,
  uploadedAt: recording.updatedAt,
  expiresAt: recording.expiresAt,
});

/**
 * The lessons of these bookings that have a video, as "bookingId:date" keys, so the lists can say
 * so. A video past its delete date does not count. `only`: SUBMITTED for the parent's list.
 */
export async function recordedLessons(bookingIds, only = {}) {
  const recordings = await SessionRecording.find({
    ...only,
    bookingId: { $in: bookingIds },
    expiresAt: { $gt: new Date() },
  })
    .select("bookingId date bytes updatedAt expiresAt contentType draft")
    .lean();
  return new Map(recordings.map((item) => [`${item.bookingId}:${item.date}`, item]));
}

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

/**
 * The videos a platform admin can watch of these sessions, by session key: a group session's id, or
 * "bookingId_date" for a weekly lesson (adminSessionsController.js). As for the parent, the video of
 * a child who is not active now is not among them.
 */
export async function adminRecordings(keys) {
  if (!sessionVideos || keys.length === 0) return new Map();
  const lessons = keys.filter((key) => key.includes("_")).map((key) => key.split("_"));
  const groups = keys.filter((key) => !key.includes("_"));
  const expiresAt = { $gt: new Date() };
  const [ofGroups, ofLessons] = await Promise.all([
    GroupRecording.find({ sessionId: { $in: groups }, expiresAt })
      .select("sessionId")
      .lean(),
    lessons.length
      ? SessionRecording.find({
          $or: lessons.map(([bookingId, date]) => ({ bookingId, date })),
          expiresAt,
        })
          .select("bookingId date childId")
          .lean()
      : [],
  ]);
  const active = new Set(
    (
      await Child.distinct("_id", {
        _id: { $in: ofLessons.map((item) => item.childId) },
        status: "active",
      })
    ).map(String),
  );
  return new Map([
    ...ofGroups.map((item) => [String(item.sessionId), { groupRecordingId: String(item._id) }]),
    ...ofLessons
      .filter((item) => active.has(String(item.childId)))
      .map((item) => [`${item.bookingId}_${item.date}`, { recordingId: String(item._id) }]),
  ]);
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

/** Deletes the videos that match. Gives back how many. */
async function deleteVideos(Model, filter) {
  const recordings = await Model.find(filter).select("+storageKey").lean();
  for (const recording of recordings) {
    // The file first: if this fails, the record still says it must be deleted
    if (sessionVideos) await sessionVideos.remove(recording.storageKey);
    await Model.deleteOne({ _id: recording._id });
  }
  return recordings.length;
}

/**
 * Deletes every video a child may be in (the child's deletion, BE-13). One child cannot be cut out
 * of a group session's video, so all of it goes.
 */
export async function removeChildSessionVideos(childId) {
  await deleteVideos(SessionRecording, { childId });
  const sessionIds = await GroupEnrollment.distinct("sessionId", { childId });
  await deleteVideos(GroupRecording, { sessionId: { $in: sessionIds } });
}

/** Deletes the videos past their delete date. Gives back how many. */
export async function deleteExpiredRecordings(now = new Date()) {
  const expired = { expiresAt: { $lte: now } };
  const lessons = await deleteVideos(SessionRecording, expired);
  const count = lessons + (await deleteVideos(GroupRecording, expired));
  if (count > 0) {
    await noteAudit({
      action: "recordings.expired",
      meta: { field: "session videos", newValue: String(count) },
    });
  }
  return count;
}

/** Checks every hour. */
export function startRecordingExpiry() {
  const run = async () => {
    try {
      await deleteExpiredRecordings();
    } catch (error) {
      console.error(`Deleting old session videos failed: ${error.message}`);
    }
  };
  void run();
  setInterval(run, 60 * 60 * 1000).unref();
}
