// Messages between a teacher and a child's parent, as text or voice (FE-08). One conversation per
// teacher and child. Both sides use the same code: each route first finds the conversation the
// signed-in person may be in, and everything after that works only inside it.
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Booking from "../Models/Booking.js";
import Child from "../Models/Child.js";
import ConsentRecord from "../Models/ConsentRecord.js";
import Family from "../Models/Family.js";
import Notification from "../Models/Notification.js";
import TeacherMessage from "../Models/TeacherMessage.js";
import User from "../Models/User.js";
import config from "../config/env.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import { findAssignedChild, reachableChildren, teacherView } from "../teaching/assignedChild.js";
import { audioExpiryFor } from "../utils/audioExpiry.js";
import { audioTypeOf } from "../utils/audioType.js";
import { audioStorage, keepsRecordings, sha256Of } from "../utils/childRecordings.js";
import { discardVoice } from "../utils/recordingRemoval.js";
import { activeTeachers, myActiveChild } from "./bookingController.js";
import { pastLessons } from "../teaching/pastLessons.js";

const PAGE_SIZE = 30;
const MAX_REPLIES = 20;

/** The parent's side: their own child with consent, and a teacher assigned to that child now. */
async function parentSide(req) {
  const child = await myActiveChild(req);
  const teacherId = String(req.params.teacherId);
  const found = (await activeTeachers(child._id)).find(
    ({ teacher }) => String(teacher._id) === teacherId,
  );
  if (!found) throw new AppError(404, "Teacher not found");
  return { me: "parent", child, teacherId: found.teacher._id };
}

/** The teacher's side: a child assigned to them now (security gate 2), with consent. */
async function teacherSide(req) {
  const found = await findAssignedChild(req, req.params.childId);
  if (!found) throw new AppError(404, "Child not found");
  if (!(await ConsentRecord.hasActiveConsent(found.child._id))) {
    throw new AppError(403, "Active consent is required");
  }
  return { me: "teacher", child: found.child, teacherId: req.user._id };
}

const inThread = ({ child, teacherId }) => ({ childId: child._id, teacherId });
const fromOther = ({ me }) => ({ from: me === "parent" ? "teacher" : "parent" });

export const view = (message) => ({
  id: message._id,
  from: message.from,
  text: message.text,
  voice: message.voice
    ? {
        // False once the file was deleted on its date
        available: !message.voice.removedAt && message.voice.expiresAt > new Date(),
        contentType: message.voice.contentType,
        bytes: message.voice.bytes,
        expiresAt: message.voice.expiresAt,
      }
    : null,
  lesson: message.lesson
    ? { bookingId: message.lesson.bookingId, date: message.lesson.date }
    : null,
  readAt: message.readAt,
  createdAt: message.createdAt,
});

/**
 * The past lesson a teacher's note is about, when the note names one: a weekly booking of this
 * teacher with this child that had a lesson on that date, already over. One note for each lesson.
 */
async function noteLesson(thread, body) {
  if (thread.me !== "teacher" || !body.bookingId) return undefined;
  const booking = await Booking.findOne({
    _id: new mongoose.Types.ObjectId(String(body.bookingId)),
    teacherId: thread.teacherId,
    childId: thread.child._id,
  }).lean();
  if (!booking) throw new AppError(404, "Lesson not found");

  const date = String(body.date);
  if (pastLessons(booking, { from: date, to: date }).length === 0) {
    throw new AppError(400, "There is no past lesson on that date");
  }
  // The notes of this booking are few, so they are read and the date is compared here
  const notes = await TeacherMessage.find({
    teacherId: thread.teacherId,
    "lesson.bookingId": booking._id,
  })
    .select("lesson")
    .lean();
  if (notes.some((note) => note.lesson.date === date)) {
    throw new AppError(409, "A note for this lesson was already sent");
  }
  return { bookingId: booking._id, date };
}

/** The newest messages first. `?before=` (a message id) gives the next page. */
async function listMessages(req, res, thread) {
  const filter = inThread(thread);
  const { before } = req.query;
  if (before !== undefined) {
    if (!mongoose.isValidObjectId(before)) throw new AppError(400, "before must be an id");
    filter._id = { $lt: new mongoose.Types.ObjectId(String(before)) };
  }
  const [found, unread] = await Promise.all([
    TeacherMessage.find(filter)
      .sort({ _id: -1 })
      .limit(PAGE_SIZE + 1)
      .lean(),
    TeacherMessage.countDocuments({ ...inThread(thread), ...fromOther(thread), readAt: null }),
  ]);
  const page = found.slice(0, PAGE_SIZE);
  res.status(200).json({
    status: "success",
    unread,
    messages: page.map(view),
    next: found.length > PAGE_SIZE ? page.at(-1)._id : null,
  });
}

/** Encrypts and stores the sound. Gives back what the message keeps about it. */
async function keepVoice(file) {
  if (!keepsRecordings) throw new AppError(503, "Voice messages are not available");
  const contentType = audioTypeOf(file.buffer);
  if (!contentType) throw new AppError(400, "This file is not a voice recording");
  return {
    storageKey: await audioStorage.save(file.buffer),
    contentType,
    bytes: file.buffer.length,
    sha256: sha256Of(file.buffer),
    expiresAt: audioExpiryFor(new Date(), config.audioRetentionDays),
  };
}

/**
 * Tells the other side in their inbox, without the text. One unread notice per conversation is
 * enough. A parent who turned teacher notes off gets none.
 */
async function notifyOther({ me, child, teacherId }) {
  const about = { familyId: child.familyId, childId: child._id, teacherId };
  let userId = teacherId;
  let type = "parent_message";
  let title = {
    en: `New message from ${child.name}'s parent`,
    ar: `رسالة جديدة من ولي أمر ${child.name}`,
  };
  if (me === "teacher") {
    const family = await Family.findById(child.familyId).select("parentId").lean();
    const parent = await User.findById(family?.parentId).select("preferences").lean();
    if (!parent || parent.preferences?.notifications?.teacherNotes === false) return;
    userId = parent._id;
    type = "teacher_message";
    title = {
      en: `New message from ${child.name}'s teacher`,
      ar: `رسالة جديدة من معلم ${child.name}`,
    };
  }
  if (await Notification.exists({ userId, type, childId: child._id, teacherId, readAt: null })) {
    return;
  }
  await Notification.create({ ...about, userId, type, title });
}

async function sendMessage(req, res, thread) {
  const { child, teacherId, me } = thread;
  if (!req.body.text && !req.file) throw new AppError(400, "Write a message or record a voice");

  const lesson = await noteLesson(thread, req.body);
  const voice = req.file ? await keepVoice(req.file) : undefined;
  let message;
  try {
    message = await TeacherMessage.create({
      ...inThread(thread),
      familyId: child.familyId,
      from: me,
      text: req.body.text,
      voice,
      lesson,
    });
  } catch (error) {
    // No record points to the file now. If this fails too, the hourly cleanup finds it.
    if (voice) await audioStorage.remove(voice.storageKey).catch(() => {});
    // Two notes for the same lesson at once: the index keeps the first
    if (error.code === 11000) throw new AppError(409, "A note for this lesson was already sent");
    throw error;
  }

  // Consent may have been withdrawn, or the child archived, while the voice was being saved
  if (voice && !(await Child.exists({ _id: child._id, status: "active" }))) {
    await discardVoice(message._id);
    throw new AppError(403, "Active consent is required");
  }

  try {
    await notifyOther({ me, child, teacherId });
  } catch (error) {
    console.error(`No notice for message ${message._id}: ${error.code ?? error.name}`);
  }
  res.status(201).json({ status: "success", message: view(message) });
}

/** Marks the other side's messages as read, up to the newest one this person has seen. */
async function markRead(req, res, thread) {
  const last = new mongoose.Types.ObjectId(String(req.body.lastMessageId));
  const { modifiedCount } = await TeacherMessage.updateMany(
    { ...inThread(thread), ...fromOther(thread), _id: { $lte: last }, readAt: null },
    { $set: { readAt: new Date() } },
  );
  res.status(200).json({ status: "success", read: modifiedCount });
}

/** The sound itself, with the normal login: there is no link that works without one. */
async function playVoice(req, res, thread) {
  const notFound = () => new AppError(404, "Voice message not found");
  if (!keepsRecordings || !mongoose.isValidObjectId(req.params.messageId)) throw notFound();
  const message = await TeacherMessage.findOne({
    ...inThread(thread),
    _id: { $eq: String(req.params.messageId) },
    "voice.expiresAt": { $gt: new Date() },
  }).select("+voice.storageKey +voice.sha256");
  if (!message?.voice?.storageKey) throw notFound();

  const audio = await audioStorage.read(message.voice.storageKey);
  // A damaged or replaced file is never played
  if (!audio || sha256Of(audio) !== message.voice.sha256) throw notFound();
  res.set("Content-Type", message.voice.contentType);
  res.send(audio);
}

/**
 * What parents wrote to a teacher: the newest message of each child's parent, newest first, with
 * how many are unread, at most `limit` of them. Only the conversations the teacher can open now.
 * Used by GET /teacher/messages and the teacher's dashboard.
 */
export async function parentReplies(teacherId, limit = MAX_REPLIES) {
  const assignments = await TeacherAssignment.find({ teacherId, status: "active" })
    .select("childId")
    .lean();
  const children = new Map();
  for (const child of await reachableChildren(assignments)) {
    if (await ConsentRecord.hasActiveConsent(child._id)) children.set(String(child._id), child);
  }

  const replies = await TeacherMessage.aggregate([
    {
      $match: {
        teacherId,
        childId: { $in: [...children.values()].map((child) => child._id) },
        from: "parent",
      },
    },
    { $sort: { _id: -1 } },
    {
      $group: {
        _id: "$childId",
        newest: { $first: "$$ROOT" },
        unread: { $sum: { $cond: [{ $eq: [{ $ifNull: ["$readAt", null] }, null] }, 1, 0] } },
      },
    },
    { $sort: { "newest._id": -1 } },
  ]);
  return {
    unread: replies.reduce((sum, reply) => sum + reply.unread, 0),
    replies: replies.slice(0, limit).map(({ _id, newest, unread }) => ({
      child: teacherView(children.get(String(_id))),
      unread,
      message: view(newest),
    })),
  };
}

/** GET /teacher/messages: what parents wrote, for the teacher's home. */
export async function listParentReplies(req, res) {
  res.status(200).json({ status: "success", ...(await parentReplies(req.user._id)) });
}

const on = (side, action) => async (req, res) => action(req, res, await side(req));

// /children/:id/teachers/:teacherId/messages
export const listParentMessages = on(parentSide, listMessages);
export const sendParentMessage = on(parentSide, sendMessage);
export const readParentMessages = on(parentSide, markRead);
export const playParentVoice = on(parentSide, playVoice);
// /teacher/children/:childId/messages
export const listTeacherMessages = on(teacherSide, listMessages);
export const sendTeacherMessage = on(teacherSide, sendMessage);
export const readTeacherMessages = on(teacherSide, markRead);
export const playTeacherVoice = on(teacherSide, playVoice);
