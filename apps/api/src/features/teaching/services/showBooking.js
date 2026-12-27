import { toClock } from "./weeklyTime.js";
import { dayOf } from "../../../shared/days.js";
import { readIn } from "./teacherZone.js";
import { lessonWindow, topicOf } from "./lessonRoom.js";

export const showBooking = (booking) => ({
  id: booking._id,
  teacherId: booking.teacherId,
  childId: booking.childId,
  weekday: booking.weekday,
  start: toClock(booking.start),
  end: toClock(booking.start + booking.minutes),
  minutes: booking.minutes,
  timeZone: booking.timeZone,
  // The date of the first lesson, or null: from the booking on
  startsOn: booking.startsOn ?? null,
  // The parent asked for a time outside the teacher's weekly hours
  outsideHours: booking.outsideHours === true,
  status: booking.status,
  // "pending": a parent's request the teacher has not accepted yet
  approval: booking.approval ?? "accepted",
  // The title the teacher gave the session, and what they told the parent when accepting
  title: booking.title ?? null,
  acceptNote: booking.acceptNote ?? null,
  subject: booking.subject ?? null,
  // What the parent asked for when booking. null: left to the teacher
  topic: booking.topic ?? null,
  // What the parent wrote for the teacher when booking
  parentNote: booking.parentNote ?? null,
  // Only whether there is a link: a family gets the link itself from the room route
  hasMeetingLink: Boolean(booking.meetingUrl),
  ...comingLessons(booking),
});

/**
 * A booking as its teacher reads it: the weekday, the hours and the first day where the teacher is
 * now. `nextLesson.date` still names the lesson in addresses; `nextLesson.day` is the teacher's day.
 */
export function showToTeacher(booking, timeZone) {
  const shown = showBooking(booking);
  const there = readIn(booking, timeZone);
  return {
    ...shown,
    weekday: there.weekday,
    start: toClock(there.start),
    end: toClock(there.start + booking.minutes),
    timeZone,
    startsOn: there.startsOn ?? null,
    nextLesson: shown.nextLesson && {
      ...shown.nextLesson,
      day: dayOf(shown.nextLesson.startsAt, timeZone),
    },
  };
}

/** The next lesson that will happen, and the coming dates with a topic or cancelled on their own. */
function comingLessons(booking) {
  if (booking.status !== "active" || booking.approval === "pending")
    return { nextLesson: null, topics: [], cancelledDates: [], notInPlan: [] };
  const { date, startsAt, closesAt } = lessonWindow(booking);
  const today = dayOf(new Date(), booking.timeZone);
  const coming = (which) =>
    (booking.skipped ?? [])
      .filter((skip) => skip.date >= today && which(skip))
      .map((skip) => skip.date)
      .sort();
  return {
    nextLesson: { date, startsAt, endsAt: closesAt, topic: topicOf(booking, date) },
    topics: (booking.topics ?? [])
      .filter((item) => item.date >= today)
      .map((item) => ({ date: item.date, topic: item.topic }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    cancelledDates: coming((skip) => skip.by !== "plan"),
    // The weeks the family's plan has no session for (src/features/teaching/services/planLessons.js)
    notInPlan: coming((skip) => skip.by === "plan"),
  };
}
