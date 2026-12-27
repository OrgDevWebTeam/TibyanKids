import { JOIN_OPENS_MINUTES } from "@/shared/utils/family-sessions";
import { type RoomLesson } from "@/shared/utils/room-lesson";
import { type NextLesson } from "@/shared/api/sessions-api";

/** A child's booked lesson that starts in 15 minutes or less, or is under way. */
export type ChildLesson = {
  booking: RoomLesson;
  next: NextLesson;
  /** Whole minutes until it starts, rounded up; 0 once it has started. */
  minutesLeft: number;
};

const MINUTE_MS = 60_000;

/**
 * The child's lesson to remind them of now: from 15 minutes before it starts, as the API's reminder
 * and its room, until it ends. Cancelled dates are never `nextLesson`, so they give no reminder.
 */
export function childLessonNow(bookings: RoomLesson[], now: Date): ChildLesson | undefined {
  return bookings
    .flatMap((booking) => {
      const next = booking.nextLesson;
      if (!next) return [];
      const left = Date.parse(next.startsAt) - now.getTime();
      const due = left <= JOIN_OPENS_MINUTES * MINUTE_MS && now.getTime() < Date.parse(next.endsAt);
      return due ? [{ booking, next, minutesLeft: Math.max(0, Math.ceil(left / MINUTE_MS)) }] : [];
    })
    .sort((a, b) => Date.parse(a.next.startsAt) - Date.parse(b.next.startsAt))[0];
}
