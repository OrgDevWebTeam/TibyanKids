// The video of a one-to-one session (Session details · Session recording): the teacher uploads it
// once the lesson is over and submits it, and only the child's parent and the platform admins can watch it. The video of a group session
// (groupRecordingController.js) is played and deleted here too. The link to watch one works for a
// few hours (the player cannot send the login token). Kept encrypted, and deleted after
// SESSION_VIDEO_RETENTION_DAYS (deleteExpiredRecordings).
import { rm } from "node:fs/promises";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Child from "../../children/models/Child.js";
import GroupRecording from "../models/GroupRecording.js";
import SessionRecording from "../models/SessionRecording.js";
import config from "../../../shared/settings/env.js";
import AppError from "../../../shared/AppError.js";
import { createSessionVideoStorage } from "../../../shared/storage/sessionVideoStorage.js";
import { findBookedChild } from "../services/assignedChild.js";
import { pastLessons } from "../services/pastLessons.js";
import { DRAFT, SUBMITTED, alreadySubmitted } from "../services/sessionDrafts.js";
import { lessonDateSchema } from "../validation/teacherValidation.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// Off until a key is set: no video is ever stored unencrypted
export const sessionVideos = config.sessionVideoKey
  ? createSessionVideoStorage({ directory: config.sessionVideoDir, hexKey: config.sessionVideoKey })
  : null;

export const notFound = () => new AppError(404, "Recording not found");

export function lessonOf(req) {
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
