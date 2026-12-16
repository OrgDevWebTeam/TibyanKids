import { type RoomLesson } from "@/features/sessions/room-lesson";

/** A booked lesson about to start or under way, behind its "lesson starting" notice. */
export type LiveLesson = { booking: RoomLesson; familyTimeZone: string; teacherName?: string };

const MINUTE_MS = 60_000;
/** The reminder comes 15 minutes before the lesson, give or take the API's clock. */
const EARLIEST_MS = 16 * MINUTE_MS;

/**
 * Whether the notice is about the lesson's next date and that lesson has not ended. The same weekly
 * lesson has a notice for every week, so an older one is not live.
 */
export function isLive({ booking }: LiveLesson, createdAt: string, now: Date): boolean {
  const next = booking.nextLesson;
  if (!next) return false;
  return (
    Date.parse(createdAt) >= Date.parse(next.startsAt) - EARLIEST_MS &&
    now.getTime() < Date.parse(next.endsAt)
  );
}

/** Whole minutes until the lesson starts, rounded up; 0 once it has started. */
export function minutesLeft({ booking }: LiveLesson, now: Date): number {
  const start = Date.parse(booking.nextLesson?.startsAt ?? "");
  return Math.max(0, Math.ceil((start - now.getTime()) / MINUTE_MS)) || 0;
}
