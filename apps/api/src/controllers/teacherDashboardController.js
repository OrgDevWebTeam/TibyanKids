// GET /teacher/dashboard (Figma "tibyan v2", Teacher dashboard, 13 · Dashboard): the teacher's home
// in one request. The lessons of today and of the next 7 days, the recitations waiting for them,
// the newest parent replies, and the numbers on the tiles. Only children the teacher is assigned to
// now (src/teaching/assignedChild.js, security gate 2), and only the limited child view.
import Booking from "../Models/Booking.js";
import GroupSession from "../Models/GroupSession.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import TeacherAvailability from "../Models/TeacherAvailability.js";
import TeacherNote from "../Models/TeacherNote.js";
import { settings } from "../config/platformSettings.js";
import { reachableChildren, teacherView } from "../teaching/assignedChild.js";
import { addDays, dayOf, startOfDay } from "../summaries/days.js";
import { weekdayOf } from "../planner/planDay.js";
import { isSkipped, lessonTimes, topicOf } from "../teaching/lessonRoom.js";
import { toClock } from "../teaching/weeklyTime.js";
import { parentReplies } from "./messageController.js";

/** "This week" is today and the 6 days after it. */
const WEEK_DAYS = 7;
/** The notes with a recording the teacher listens to: the Quran reviews' Waiting list. */
const WAITING_SOURCES = ["uncertain_ayah", "retry_limit"];
/** How many rows the Recitations and Replies cards show; the links lead to the full lists. */
const SHOWN_RECITATIONS = 3;
const SHOWN_REPLIES = 2;

const MINUTE_MS = 60 * 1000;

/** The clock time of an instant on its day, "HH:MM", in the time zone. */
const clockOf = (instant, date, timeZone) =>
  toClock(Math.round((instant.getTime() - startOfDay(date, timeZone).getTime()) / MINUTE_MS));

/** The weekly lessons on the days `from` to `to` (both included) that have not ended yet. */
function weeklyLessons(bookings, children, { from, to, now }) {
  const lessons = [];
  for (const booking of bookings) {
    for (let date = from; date <= to; date = addDays(date, 1)) {
      if (weekdayOf(date) !== booking.weekday || isSkipped(booking, date)) continue;
      const { startsAt, closesAt } = lessonTimes(booking, date);
      if (closesAt <= now) continue;
      lessons.push({
        kind: "one_to_one",
        id: booking._id,
        date,
        start: toClock(booking.start),
        end: toClock(booking.start + booking.minutes),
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
    const date = dayOf(session.startsAt, timeZone);
    return {
      kind: "group",
      id: session._id,
      date,
      start: clockOf(session.startsAt, date, timeZone),
      end: clockOf(session.endsAt, date, timeZone),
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
  const timeZone = settings.timeZone;
  const today = dayOf(now, timeZone);
  const lastDay = addDays(today, WEEK_DAYS - 1);

  const assignments = await TeacherAssignment.find({ teacherId, status: "active" })
    .select("childId")
    .lean();
  const children = new Map(
    (await reachableChildren(assignments)).map((child) => [String(child._id), child]),
  );
  const childIds = [...children.values()].map((child) => child._id);
  const waiting = { childId: { $in: childIds }, status: "open", source: { $in: WAITING_SOURCES } };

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

  const myBookings = allBookings.filter((booking) => children.has(String(booking.childId)));
  const sessions = [
    ...weeklyLessons(myBookings, children, { from: today, to: lastDay, now }),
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
      students: children.size,
    },
    sessions,
    recitations: notes.map((note) => ({
      id: note._id,
      source: note.source,
      surah: note.surah,
      ayah: note.ayah,
      createdAt: note.createdAt,
      child: teacherView(children.get(String(note.childId))),
    })),
    replies: replies.replies,
  });
}
