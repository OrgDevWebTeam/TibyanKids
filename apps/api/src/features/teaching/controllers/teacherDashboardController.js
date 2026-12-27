// GET /teacher/dashboard (Figma "tibyan v2", Teacher dashboard, 13 · Dashboard): the teacher's home
// in one request. The lessons of today and of the next 7 days, the recitations waiting for them,
// the newest parent replies, and the numbers on the tiles. Only children the teacher is assigned to
// now (src/features/teaching/services/assignedChild.js, security gate 2), and only the limited child view.
import Booking from "../models/Booking.js";
import GroupSession from "../models/GroupSession.js";
import TeacherAvailability from "../models/TeacherAvailability.js";
import TeacherNote from "../models/TeacherNote.js";
import { lessonChildren, teacherView } from "../services/assignedChild.js";
import { addDays, clockAt, dayOf, startOfDay } from "../../../shared/days.js";
import { weekdayOf } from "../../tasks/services/planDay.js";
import { isSkipped, lessonTimes, topicOf } from "../services/lessonRoom.js";
import { teacherZone } from "../services/teacherZone.js";
import { readingText } from "../../arabic/services/arabicItems.js";
import { WAITING_SOURCES } from "../services/noteRules.js";
import { reviewScope } from "../services/reviewTeacher.js";
import { toClock } from "../services/weeklyTime.js";
import { parentReplies } from "./messageController.js";

/** "This week" is today and the 6 days after it. */
const WEEK_DAYS = 7;
/** How many rows the Recitations and Replies cards show; the links lead to the full lists. */
const SHOWN_RECITATIONS = 3;
const SHOWN_REPLIES = 2;

/**
 * The weekly lessons on the teacher's days `from` to `to` (both included) that have not ended yet.
 * A lesson booked in another zone can be on the day before or after there.
 */
function weeklyLessons(bookings, children, { from, to, now, timeZone }) {
  const lessons = [];
  for (const booking of bookings) {
    for (let date = addDays(from, -1); date <= addDays(to, 1); date = addDays(date, 1)) {
      if (weekdayOf(date) !== booking.weekday || isSkipped(booking, date)) continue;
      const { startsAt, closesAt } = lessonTimes(booking, date);
      const there = clockAt(startsAt, timeZone);
      if (closesAt <= now || there.date < from || there.date > to) continue;
      lessons.push({
        kind: "one_to_one",
        id: booking._id,
        date: there.date,
        start: toClock(there.minute),
        end: toClock(there.minute + booking.minutes),
        startsAt,
        endsAt: closesAt,
        topic: topicOf(booking, date),
        child: teacherView(children.get(String(booking.childId))),
      });
    }
  }
  return lessons;
}

/** The teacher's group sessions on those days that have not ended yet. */
function groupLessons(sessions, timeZone) {
  return sessions.map((session) => {
    const start = clockAt(session.startsAt, timeZone);
    return {
      kind: "group",
      id: session._id,
      date: start.date,
      start: toClock(start.minute),
      end: toClock(start.minute + session.minutes),
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      topic: session.title,
      child: null,
    };
  });
}

/** The minutes of the weekly hours that no weekly lesson takes. */
function openMinutes(windows, bookings) {
  const offered = windows.reduce((sum, window) => sum + (window.end - window.start), 0);
  const booked = bookings.reduce((sum, booking) => sum + booking.minutes, 0);
  return Math.max(0, offered - booked);
}

export async function getTeacherDashboard(req, res) {
  const teacherId = req.user._id;
  const now = new Date();
  const timeZone = await teacherZone(teacherId);
  const today = dayOf(now, timeZone);
  const lastDay = addDays(today, WEEK_DAYS - 1);

  // The teacher's students: the children assigned to them (after a first session together)
  const { students, open } = await reviewScope(teacherId, now);
  // The children of the teacher's lessons: their students, and those booked before a first session
  const booked = await Booking.find({ teacherId, status: "active" })
    .select("childId assignmentId")
    .lean();
  const children = new Map(
    (await lessonChildren(teacherId, booked)).map((child) => [String(child._id), child]),
  );
  const waiting = { ...open, source: { $in: WAITING_SOURCES } };

  const [allBookings, groups, availability, toReview, notes, replies] = await Promise.all([
    // Every weekly lesson that is on takes its hour, also one with a child the teacher no longer sees
    Booking.find({ teacherId, status: "active" }).lean(),
    GroupSession.find({
      teacherId,
      status: "active",
      endsAt: { $gt: now },
      startsAt: { $lt: startOfDay(addDays(lastDay, 1), timeZone) },
    })
      .sort({ startsAt: 1 })
      .lean(),
    TeacherAvailability.findOne({ teacherId }).lean(),
    TeacherNote.countDocuments(waiting),
    // Oldest first, as the Waiting list
    TeacherNote.find(waiting).sort({ createdAt: 1, _id: 1 }).limit(SHOWN_RECITATIONS).lean(),
    parentReplies(teacherId, SHOWN_REPLIES),
  ]);

  // Requests the teacher has not accepted are not lessons yet (Reserved sessions shows them)
  const myBookings = allBookings.filter(
    (booking) => booking.approval !== "pending" && children.has(String(booking.childId)),
  );
  const sessions = [
    ...weeklyLessons(myBookings, children, { from: today, to: lastDay, now, timeZone }),
    ...groupLessons(groups, timeZone),
  ].sort((a, b) => a.startsAt - b.startsAt);

  res.status(200).json({
    status: "success",
    timeZone,
    today,
    counts: {
      sessionsToday: sessions.filter((session) => session.date === today).length,
      sessionsThisWeek: sessions.length,
      recitations: toReview,
      newReplies: replies.unread,
      openMinutes: openMinutes(availability?.windows ?? [], allBookings),
      students: students.size,
    },
    sessions,
    recitations: notes.map((note) => ({
      id: note._id,
      source: note.source,
      surah: note.surah ?? null,
      ayah: note.ayah ?? null,
      // Arabic: the word or the sentence the child read
      reading: note.itemCode
        ? { stage: note.stage, text: readingText(note.stage, note.itemCode) }
        : null,
      createdAt: note.createdAt,
      // null: a child without a teacher, whom any teacher can review
      child: students.has(String(note.childId))
        ? teacherView(students.get(String(note.childId)))
        : null,
    })),
    replies: replies.replies,
  });
}
