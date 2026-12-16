import { type LessonNote, type PastLesson } from "./teacher-api";

// Where a past lesson's note stands (Figma "tibyan v2", 3 · Reserved sessions · Past). The API does
// not keep which replies the teacher has read, so this device does: "New reply" until they open it.

export type NoteStatus = "reply" | "sent" | "none";

const STORAGE_NAME = "tibyan.teacher.replies.v1";
/** The replies of about a year of lessons; older ones are no longer in the list. */
const KEPT = 300;

function readReplies(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(STORAGE_NAME) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Whether the parent's reply to the note has not been opened on this device. */
export const isNewReply = (note: LessonNote | null): boolean =>
  Boolean(note?.reply) && !readReplies().includes(note?.id ?? "");

/** The teacher opened the reply. */
export function markReplyRead(note: LessonNote): void {
  if (!isNewReply(note)) return;
  try {
    localStorage.setItem(STORAGE_NAME, JSON.stringify([...readReplies(), note.id].slice(-KEPT)));
  } catch {
    // Storage is full or off: it stays new.
  }
}

export function noteStatus({ note }: Pick<PastLesson, "note">): NoteStatus {
  if (!note) return "none";
  return isNewReply(note) ? "reply" : "sent";
}

/** How many lessons are in each status, for the After-session follow-up panel. */
export function countStatuses(lessons: Pick<PastLesson, "note">[]): Record<NoteStatus, number> {
  const counts = { reply: 0, none: 0, sent: 0 };
  for (const lesson of lessons) counts[noteStatus(lesson)] += 1;
  return counts;
}
