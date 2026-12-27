// The parent's "Past sessions" (FE-08): the lessons and group sessions one child already had. Only
// the family's own child, and only the teacher's name. `hasRecording` says whether the teacher
// uploaded the video of the session.
import Booking from "../../teaching/models/Booking.js";
import GroupEnrollment from "../../teaching/models/GroupEnrollment.js";
import GroupSession from "../../teaching/models/GroupSession.js";
import User from "../../accounts/models/User.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { addDays, startOfDay } from "../../../shared/days.js";
import { wasSeated } from "../../teaching/services/groupSeats.js";
import { historyRange, withJoined } from "../../teaching/services/lessonHistory.js";
import { topicOf } from "../../teaching/services/lessonRoom.js";
import { pastLessons } from "../../teaching/services/pastLessons.js";
import { SUBMITTED } from "../../teaching/services/sessionDrafts.js";
import { sessionNotes, showParentNote } from "../../teaching/services/pastSessionNotes.js";
import { familyZone } from "../../../shared/familyZone.js";
import { pastLessonsQuerySchema } from "../../teaching/validation/teacherValidation.js";
import { myActiveChild } from "../../teaching/controllers/bookingController.js";
import { groupRecordings } from "../../teaching/controllers/groupRecordingController.js";
import { recordedLessons } from "../../teaching/controllers/sessionRecordingController.js";

/** The weekly lessons that started from `since` up to `until`, with the ones before a cancel. */
async function weeklyHistory(childId, { from, to, since, until }) {
  const bookings = await Booking.find({
    childId,
    createdAt: { $lt: until },
    approval: { $ne: "pending" },
    $or: [{ cancelledAt: null }, { cancelledAt: { $gt: since } }],
  }).lean();
  const lessons = bookings.flatMap((booking) =>
    // A day more on each side: the teacher's day can differ from the family's
    pastLessons(booking, { from: addDays(from, -1), to: addDays(to, 1) })
      .filter(({ startsAt }) => startsAt >= since && startsAt < until)
      .map(({ date, startsAt, opensAt, endsAt }) => ({
        kind: "weekly",
        bookingId: booking._id,
        date,
        startsAt,
        opensAt,
        endsAt,
        title: topicOf(booking, date),
        subject: booking.subject ?? null,
        teacherId: booking.teacherId,
      })),
  );
  return withJoined(lessons);
}

/** The group sessions the child had a seat in when they started. */
async function groupHistory(childId, { since, until }) {
  const seats = await GroupEnrollment.find({ childId }).select("sessionId cancelledAt").lean();
  const sessions = await GroupSession.find({
    _id: { $in: seats.map((seat) => seat.sessionId) },
    status: "active",
    startsAt: { $gte: since, $lt: until },
    endsAt: { $lte: new Date() },
  }).lean();
  return sessions
    .filter((session) =>
      seats.some((seat) => seat.sessionId.equals(session._id) && wasSeated(seat, session)),
    )
    .map((session) => ({
      kind: "group",
      groupSessionId: session._id,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      title: session.title,
      subject: session.subject,
      teacherId: session.teacherId,
      // Another family's parent joins the same room, so this is not worked out for a group
      joined: null,
    }));
}

/** GET /children/:id/sessions/past?from=&to=, newest first. The days are the family's. */
export async function listPastSessions(req, res) {
  const query = pastLessonsQuerySchema.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const child = await myActiveChild(req);

  const timeZone = familyZone(req.family);
  const { from, to } = historyRange(query.data, timeZone);
  const range = {
    from,
    to,
    since: startOfDay(from, timeZone),
    until: startOfDay(addDays(to, 1), timeZone),
  };
  const sessions = [
    ...(await weeklyHistory(child._id, range)),
    ...(await groupHistory(child._id, range)),
  ].sort((a, b) => b.startsAt - a.startsAt);

  // Also a teacher who no longer has the child: they did give the lesson
  const teachers = await User.find({ _id: { $in: sessions.map((item) => item.teacherId) } })
    .select("name")
    .lean();
  const names = new Map(teachers.map((teacher) => [String(teacher._id), teacher.name ?? null]));

  const noteOf = await sessionNotes({ childId: child._id, ...SUBMITTED }, showParentNote);
  // The lessons the teacher uploaded a video of, which the parent can watch
  const recorded = await recordedLessons(
    sessions.filter((item) => item.kind === "weekly").map((item) => item.bookingId),
    SUBMITTED,
  );
  const recordedGroups = await groupRecordings(
    sessions.filter((item) => item.kind === "group").map((item) => item.groupSessionId),
    SUBMITTED,
  );

  res.status(200).json({
    status: "success",
    familyTimeZone: timeZone,
    from,
    to,
    sessions: sessions.map(({ teacherId, ...session }) => ({
      ...session,
      note: noteOf({
        childId: child._id,
        sessionId: session.bookingId ?? session.groupSessionId,
        date: session.date,
      }),
      teacher: { id: teacherId, name: names.get(String(teacherId)) ?? null },
      hasRecording:
        session.kind === "weekly"
          ? recorded.has(`${session.bookingId}:${session.date}`)
          : recordedGroups.has(String(session.groupSessionId)),
    })),
  });
}
