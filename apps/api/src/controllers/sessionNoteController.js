// The teacher's note after a session and the parent's one reply (FE-08, docs/contracts/lessons.md).
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Booking from "../Models/Booking.js";
import GroupEnrollment from "../Models/GroupEnrollment.js";
import GroupSession from "../Models/GroupSession.js";
import Notification from "../Models/Notification.js";
import SessionNote from "../Models/SessionNote.js";
import { findAssignedChild, findBookedChild } from "../teaching/assignedChild.js";
import { seatedIn } from "../teaching/groupSeats.js";
import { topicOf } from "../teaching/lessonRoom.js";
import { tellSessionNote } from "../teaching/noteNotices.js";
import { pastLessons } from "../teaching/pastLessons.js";
import { showParentNote, showTeacherNote } from "../teaching/sessionNotes.js";
import { lessonDateSchema } from "../validations/teacherValidation.js";
import { myActiveChild } from "./bookingController.js";

const idOf = (value, what) => {
  if (!mongoose.isValidObjectId(value)) throw new AppError(404, `${what} not found`);
  return { $eq: String(value) };
};

/** Writes the note, or changes it while the parent has not replied. */
async function saveNote(session, text) {
  const write = () =>
    SessionNote.findOneAndUpdate(
      { childId: session.childId, sessionId: session.sessionId, date: session.date, reply: null },
      { $set: { text } },
      { returnDocument: "after", runValidators: true },
    );
  const changed = await write();
  if (changed) return changed;
  try {
    return await SessionNote.create({ ...session, text });
  } catch (error) {
    if (error.code !== 11000) throw error;
    // Saved twice at the same moment, or the parent already replied to it
    const again = await write();
    if (!again) throw new AppError(409, "The parent already replied to this note");
    return again;
  }
}

/** PUT /teacher/bookings/:bookingId/lessons/:date/note */
export async function saveLessonNote(req, res) {
  const date = lessonDateSchema.safeParse(req.params.date);
  if (!date.success) throw new AppError(404, "Lesson not found");
  // Also a weekly lesson that has ended since: this lesson was still given
  const booking = await Booking.findOne({
    _id: idOf(req.params.bookingId, "Lesson"),
    teacherId: req.user._id,
  }).lean();
  const found = booking && (await findBookedChild(req, booking));
  if (!found) throw new AppError(404, "Lesson not found");
  if (pastLessons(booking, { from: date.data, to: date.data }).length === 0) {
    throw new AppError(409, "A note is for a lesson that is over");
  }
  const note = await saveNote(
    {
      familyId: booking.familyId,
      childId: booking.childId,
      teacherId: req.user._id,
      kind: "weekly",
      sessionId: booking._id,
      date: date.data,
    },
    req.body.text,
  );
  await tellSessionNote(note, {
    child: found.child,
    teacher: req.user,
    topic: topicOf(booking, date.data),
    subject: booking.subject,
  });
  res.status(200).json({ status: "success", note: showTeacherNote(note) });
}

/** The child who was in this group session of the teacher, if the teacher may still see them. */
async function findSeatedChild(req, session, childId) {
  if (!mongoose.isValidObjectId(childId)) return null;
  // The latest: a child who left and came back has two seats
  const seat = await GroupEnrollment.findOne({
    ...seatedIn(session),
    childId: { $eq: String(childId) },
  })
    .sort({ _id: -1 })
    .lean();
  // Without a seat, the same refusal as for any child who is not theirs
  return seat
    ? findBookedChild(req, { ...seat, teacherId: req.user._id })
    : (await findAssignedChild(req, childId), null);
}

/** PUT /teacher/group-sessions/:sessionId/children/:childId/note */
export async function saveGroupNote(req, res) {
  const session = await GroupSession.findOne({
    _id: idOf(req.params.sessionId, "Session"),
    teacherId: req.user._id,
    status: "active",
  }).lean();
  const found = session && (await findSeatedChild(req, session, req.params.childId));
  if (!found) throw new AppError(404, "Session not found");
  if (session.endsAt > new Date()) throw new AppError(409, "A note is for a session that is over");
  const note = await saveNote(
    {
      familyId: found.child.familyId,
      childId: found.child._id,
      teacherId: req.user._id,
      kind: "group",
      sessionId: session._id,
      date: null,
    },
    req.body.text,
  );
  await tellSessionNote(note, {
    child: found.child,
    teacher: req.user,
    topic: session.title,
    subject: session.subject,
  });
  res.status(200).json({ status: "success", note: showTeacherNote(note) });
}

/** PATCH /teacher/session-notes/:noteId/read: the teacher opened the reply. The first time is kept. */
export async function readNoteReply(req, res) {
  const mine = { _id: idOf(req.params.noteId, "Note"), teacherId: req.user._id };
  const note = await SessionNote.findOne(mine).lean();
  // A child with only a seat in the group session is reached through that session
  const group = note?.kind === "group" && (await GroupSession.findById(note.sessionId).lean());
  const found =
    note &&
    (group
      ? await findSeatedChild(req, group, note.childId)
      : await findAssignedChild(req, note.childId));
  if (!found) throw new AppError(404, "Note not found");
  if (!note.reply) throw new AppError(409, "The parent has not replied to this note");
  await SessionNote.updateOne(
    { ...mine, replyReadAt: null },
    { $set: { replyReadAt: new Date() } },
  );
  const read = await SessionNote.findOne(mine).lean();
  if (!read) throw new AppError(404, "Note not found");
  res.status(200).json({ status: "success", note: showTeacherNote(read) });
}

/** PATCH /children/:id/session-notes/read: the parent saw these notes. The first time is kept. */
export async function readSessionNotes(req, res) {
  const child = await myActiveChild(req);
  const { modifiedCount } = await SessionNote.updateMany(
    { _id: { $in: req.body.noteIds }, childId: child._id, readAt: null },
    { $set: { readAt: new Date() } },
  );
  // Their notices in the inbox say nothing new any more
  await Notification.updateMany(
    { userId: req.user._id, childId: child._id, noteId: { $in: req.body.noteIds }, readAt: null },
    { $set: { readAt: new Date() } },
  );
  res.status(200).json({ status: "success", read: modifiedCount });
}

/** POST /children/:id/session-notes/:noteId/reply: the parent answers once. */
export async function replyToSessionNote(req, res) {
  const child = await myActiveChild(req);
  const mine = { _id: idOf(req.params.noteId, "Note"), childId: child._id };
  const note = await SessionNote.findOneAndUpdate(
    { ...mine, reply: null },
    { $set: { reply: { text: req.body.text, createdAt: new Date() } } },
    { returnDocument: "after", runValidators: true },
  );
  if (!note) {
    if (await SessionNote.exists(mine)) throw new AppError(409, "You already replied to this note");
    throw new AppError(404, "Note not found");
  }
  res.status(201).json({ status: "success", note: showParentNote(note) });
}
