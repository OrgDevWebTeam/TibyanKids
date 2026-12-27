// The teacher's note about a past session, as the parent and the teacher read it (FE-08).
import SessionNote from "../models/SessionNote.js";

/** One text for a child's lesson. */
const key = ({ childId, sessionId, date }) => `${childId} ${sessionId} ${date ?? ""}`;

/** The teacher's note as the app shows it. */
const showSessionNote = (note) => ({
  id: note._id,
  text: note.text,
  createdAt: note.sentAt ?? note.createdAt,
  reply: note.reply ? { text: note.reply.text, createdAt: note.reply.createdAt } : null,
});

/** The same for the parent, who also sees whether they have read the note. */
export const showParentNote = (note) => ({
  ...showSessionNote(note),
  readAt: note.readAt ?? null,
});

/** The same for the teacher, who also sees whether they submitted it and have read the reply. */
export const showTeacherNote = (note) => ({
  ...showSessionNote(note),
  submitted: !note.draft,
  replyReadAt: note.replyReadAt ?? null,
});

/** The notes of these sessions, read once: a function that gives one session's note, or null. */
export async function sessionNotes(filter, show = showSessionNote) {
  const notes = await SessionNote.find(filter).lean();
  const byKey = new Map(notes.map((note) => [key(note), show(note)]));
  return (session) => byKey.get(key(session)) ?? null;
}
