// The note a teacher sent the parent about each past lesson (Reserved sessions · Past): the
// lesson's note, or null, and whether the parent wrote back after it and the teacher has not read
// it yet ("New reply").
import TeacherMessage from "../Models/TeacherMessage.js";
import { view } from "../controllers/messageController.js";

const keyOf = (bookingId, date) => `${bookingId}:${date}`;

/** `lessons` ({ bookingId, date, child }) with `note` and `newReply` added. */
export async function withNotes(lessons, teacherId) {
  if (lessons.length === 0) return lessons;

  const bookingIds = [...new Map(lessons.map((l) => [String(l.bookingId), l.bookingId])).values()];
  const notes = await TeacherMessage.find({
    teacherId,
    from: "teacher",
    "lesson.bookingId": { $in: bookingIds },
  }).lean();
  const noteOf = new Map(
    notes.map((note) => [keyOf(note.lesson.bookingId, note.lesson.date), note]),
  );

  // The newest unread message from each child's parent
  const childIds = [...new Map(lessons.map((l) => [String(l.child.id), l.child.id])).values()];
  const unread = await TeacherMessage.find({
    teacherId,
    childId: { $in: childIds },
    from: "parent",
    readAt: null,
  })
    .select("childId createdAt")
    .sort({ createdAt: -1 })
    .lean();
  const newestUnread = new Map();
  for (const message of unread) {
    const child = String(message.childId);
    if (!newestUnread.has(child)) newestUnread.set(child, message.createdAt);
  }

  return lessons.map((lesson) => {
    const note = noteOf.get(keyOf(lesson.bookingId, lesson.date));
    const reply = newestUnread.get(String(lesson.child.id));
    return {
      ...lesson,
      note: note ? view(note) : null,
      newReply: Boolean(note && reply && reply > note.createdAt),
    };
  });
}
