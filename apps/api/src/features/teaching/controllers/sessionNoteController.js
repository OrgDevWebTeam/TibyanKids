// The teacher's note after a session and the parent's one reply (FE-08, docs/contracts/lessons.md).
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupSession from "../models/GroupSession.js";
import Notification from "../../accounts/models/Notification.js";
import SessionNote from "../models/SessionNote.js";
import { findAssignedChild, findBookedChild } from "../services/assignedChild.js";
import { seatedIn } from "../services/groupSeats.js";
import { DRAFT, SUBMITTED, alreadySubmitted } from "../services/sessionDrafts.js";
import { showParentNote, showTeacherNote } from "../services/pastSessionNotes.js";
import { myActiveChild } from "../services/bookableTeachers.js";
import { myPastLesson } from "./sessionRecordingController.js";

/** An id for a filter, or 404. */
const idOf = (value, what) => {
  if (!mongoose.isValidObjectId(value)) throw new AppError(404, `${what} not found`);
  return { $eq: String(value) };
};

/** Writes the note as a draft, or changes it until it is submitted. */
async function saveNote(session, text) {
  const write = () =>
    SessionNote.findOneAndUpdate(
      { childId: session.childId, sessionId: session.sessionId, date: session.date, ...DRAFT },
      { $set: { text } },
      { returnDocument: "after", runValidators: true },
    );
  const changed = await write();
  if (changed) return changed;
  try {
    return await SessionNote.create({ ...session, text, draft: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    // Saved twice at the same moment, or already submitted
    const again = await write();
    if (!again) throw alreadySubmitted("note");
    return again;
  }
}

/** PUT /teacher/bookings/:bookingId/lessons/:date/note */
export async function saveLessonNote(req, res) {
  const { booking, date } = await myPastLesson(req);
  const note = await saveNote(
    {
      familyId: booking.familyId,
      childId: booking.childId,
      teacherId: req.user._id,
      kind: "weekly",
      sessionId: booking._id,
      date,
    },
    req.body.text,
  );
  res.status(200).json({ status: "success", note: showTeacherNote(note) });
}

/** DELETE /teacher/bookings/:bookingId/lessons/:date/note: only a note not submitted yet. */
export async function deleteLessonNote(req, res) {
  const { booking, date } = await myPastLesson(req);
  const of = { childId: booking.childId, sessionId: booking._id, date };
  const { deletedCount } = await SessionNote.deleteOne({ ...of, ...DRAFT });
  if (deletedCount === 0) {
    if (await SessionNote.exists(of)) throw alreadySubmitted("note");
    throw new AppError(404, "Note not found");
  }
  res.status(204).end();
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
    { _id: { $in: req.body.noteIds }, childId: child._id, readAt: null, ...SUBMITTED },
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
  const mine = { _id: idOf(req.params.noteId, "Note"), childId: child._id, ...SUBMITTED };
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
