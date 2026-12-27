// "Submit to the parent" (docs/contracts/lessons.md): the note and the video of a session that is
// over go to the parent together, and the teacher cannot change them after that.
import Child from "../../children/models/Child.js";
import GroupRecording from "../models/GroupRecording.js";
import SessionNote from "../models/SessionNote.js";
import SessionRecording from "../models/SessionRecording.js";
import AppError from "../../../shared/AppError.js";
import { topicOf } from "../services/lessonRoom.js";
import { tellSessionNote } from "../services/noteNotices.js";
import { DRAFT } from "../services/sessionDrafts.js";
import { showTeacherNote } from "../services/pastSessionNotes.js";
import { myPastSession } from "./groupRecordingController.js";
import { myPastLesson, showRecording } from "./sessionRecordingController.js";

/**
 * Submits the drafts of one session and gives back its notes and its video. Submitting again changes
 * nothing, so it can be repeated when telling the parent failed.
 */
async function submit(notesOf, Recording, videoOf) {
  await SessionNote.updateMany(
    { ...notesOf, ...DRAFT },
    { $set: { draft: false, sentAt: new Date() } },
  );
  // `updatedAt` stays: it is when the video was uploaded
  await Recording.updateOne(
    { ...videoOf, ...DRAFT },
    { $set: { draft: false } },
    { timestamps: false },
  );
  const [notes, recording] = await Promise.all([
    SessionNote.find(notesOf).lean(),
    Recording.findOne({ ...videoOf, expiresAt: { $gt: new Date() } }).lean(),
  ]);
  if (notes.length === 0 && !recording) {
    throw new AppError(409, "Write a note or upload the recording first", "nothing_to_submit");
  }
  return { notes, recording };
}

/** POST /teacher/bookings/:bookingId/lessons/:date/submit */
export async function submitLesson(req, res) {
  const { booking, date, child } = await myPastLesson(req);
  const { notes, recording } = await submit(
    { childId: booking.childId, sessionId: booking._id, date },
    SessionRecording,
    { bookingId: booking._id, date },
  );
  const [note] = notes;
  if (note) {
    await tellSessionNote(note, {
      child,
      teacher: req.user,
      topic: topicOf(booking, date),
      subject: booking.subject,
    });
  }
  res.status(200).json({
    status: "success",
    note: note ? showTeacherNote(note) : null,
    recording: recording ? showRecording(recording) : null,
  });
}

/** POST /teacher/group-sessions/:sessionId/submit: the video, and the note about each child. */
export async function submitGroup(req, res) {
  const session = await myPastSession(req);
  const { notes, recording } = await submit(
    { sessionId: session._id, date: null },
    GroupRecording,
    {
      sessionId: session._id,
    },
  );
  const children = await Child.find({ _id: { $in: notes.map((note) => note.childId) } })
    .select("name")
    .lean();
  for (const note of notes) {
    const child = children.find(({ _id }) => _id.equals(note.childId));
    if (!child) continue;
    await tellSessionNote(note, {
      child,
      teacher: req.user,
      topic: session.title,
      subject: session.subject,
    });
  }
  res.status(200).json({
    status: "success",
    recording: recording ? showRecording(recording) : null,
  });
}
