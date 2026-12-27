// The emails to the parent and the teacher when something happens to a lesson or a group session: a
// request, an answer, a cancel, a seat. The reminders are in reminderEmails.js. They go out after
// the change is saved and answered, so a slow or failed email never holds or undoes it: a problem
// here only goes to the log, with ids and never an address.
import Family from "../../accounts/models/Family.js";
import User from "../../accounts/models/User.js";
import { familyZone } from "../../../shared/familyZone.js";
import { mailer } from "../../../shared/email/mailer.js";
import { lessonTimes, lessonWindow, topicOf } from "./lessonRoom.js";
import { teacherZone } from "./teacherZone.js";

/** The address of an account that is open and has proved it owns it, or null. */
export async function addressOf(userId) {
  const user = await User.findOne({
    _id: userId,
    status: "active",
    emailVerifiedAt: { $ne: null },
  })
    .select("email")
    .lean();
  return user?.email ?? null;
}

/** Sends an email; an error is only logged. */
async function safely(name, id, work) {
  try {
    await work();
  } catch (error) {
    console.error(`Email "${name}" for ${id} failed: ${error.message}`);
  }
}

/** `about` has the kind, the key that makes it go once, and the lesson as lessonNoticeEmail takes it. */
const toParent = (familyId, { kind, key, ...lesson }) =>
  safely(`${kind} to the parent`, key, async () => {
    const family = await Family.findById(familyId).select("parentId timeZone").lean();
    const to = family && (await addressOf(family.parentId));
    if (!to) return;
    const teacher = await User.findById(lesson.teacherId).select("name").lean();
    await mailer.sendLessonNoticeEmail({
      to,
      key,
      audience: "parent",
      kind,
      ...lesson,
      teacherName: teacher?.name,
      timeZone: familyZone(family),
    });
  });

/** Emails the teacher about a lesson. */
const toTeacher = ({ kind, key, ...lesson }) =>
  safely(`${kind} to the teacher`, key, async () => {
    const to = await addressOf(lesson.teacherId);
    if (!to) return;
    await mailer.sendLessonNoticeEmail({
      to,
      key,
      audience: "teacher",
      kind,
      ...lesson,
      timeZone: await teacherZone(lesson.teacherId),
    });
  });

/** Who cancelled, as this reader is told. */
const byFor = (reader, by) => (by === reader ? "you" : by);

/** A booking as the emails show it: the lesson of `date`, or without one the weekly lesson. */
function bookingLesson(booking, date) {
  const { startsAt, date: day } = date
    ? { ...lessonTimes(booking, date), date }
    : lessonWindow(booking);
  return {
    teacherId: booking.teacherId,
    startsAt,
    minutes: booking.minutes,
    topic: topicOf(booking, day),
    group: false,
  };
}

/** A parent asked for a weekly lesson: the teacher has to answer. */
export const mailRequested = (booking) =>
  toTeacher({ kind: "requested", key: String(booking._id), ...bookingLesson(booking) });

/** The teacher accepted. The parent's own email is sendLessonBookedEmail. */
export const mailAccepted = (booking) =>
  toTeacher({ kind: "accepted", key: String(booking._id), ...bookingLesson(booking) });

/** Emails the parent and the teacher. */
const both = (familyId, about) => Promise.all([toParent(familyId, about), toTeacher(about)]);

/** The teacher said no to a request. */
export const mailDeclined = (booking) =>
  both(booking.familyId, {
    kind: "declined",
    key: String(booking._id),
    ...bookingLesson(booking),
    weekly: true,
  });

/** Emails that a lesson was cancelled, on one `date` or for good, and by whom. */
export async function mailCancelled(booking, { date = null, by, pending = false }) {
  if (pending && by === "teacher") return mailDeclined(booking);
  const about = {
    kind: pending ? "withdrawn" : "cancelled",
    key: date ? `${booking._id}/${date}` : String(booking._id),
    ...bookingLesson(booking, date),
    weekly: !date,
  };
  await Promise.all([
    toParent(booking.familyId, { ...about, by: byFor("parent", by) }),
    toTeacher({ ...about, by: byFor("teacher", by) }),
  ]);
}

/** A group session in the form of a lesson. */
const groupLesson = (session) => ({
  teacherId: session.teacherId,
  startsAt: session.startsAt,
  minutes: session.minutes,
  topic: session.title,
  group: true,
});

/** A child took a seat in a group session. */
export const mailJoined = (session, seat) =>
  both(seat.familyId, { kind: "joined", key: String(seat._id), ...groupLesson(session) });

/** A child's seat was given back, by the parent or by the team. */
export const mailLeft = (session, seat, by = "parent") =>
  both(seat.familyId, {
    kind: "left",
    key: String(seat._id),
    ...groupLesson(session),
    by: byFor("parent", by),
  });

/** The teacher cancelled a group session: every family with a seat, and the teacher. */
export async function mailGroupCancelled(session, seats) {
  const about = { kind: "cancelled", ...groupLesson(session) };
  await toTeacher({ ...about, key: String(session._id), by: "you" });
  // One after the other: the provider takes only a few emails a second
  for (const seat of seats) {
    await toParent(seat.familyId, { ...about, key: String(seat._id), by: "teacher" });
  }
}
