import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import Family from "../../accounts/models/Family.js";
import GroupEnrollment from "../models/GroupEnrollment.js";
import Notification from "../../accounts/models/Notification.js";
import User from "../../accounts/models/User.js";
import { assignedChildFor, bookedChildFor } from "./assignedChild.js";
import { topicOf } from "./lessonRoom.js";
import { teacherZone } from "./teacherZone.js";
import { familyZone } from "../../../shared/familyZone.js";

/** Reminds one person once. A second run, or a second server, finds the reminder already there. */
async function remind(notice) {
  try {
    await Notification.create({ type: "lesson_starting", ...notice });
    return 1;
  } catch (error) {
    if (error.code === 11000) return 0;
    throw error;
  }
}

/** The child and the parent to tell, or null when this lesson will not happen. */
async function familyOf({ teacherId, childId, assignmentId }) {
  // A booking from before the child was assigned to the teacher has no assignment yet
  const found = assignmentId
    ? await assignedChildFor(teacherId, childId)
    : await bookedChildFor(teacherId, { teacherId, childId });
  if (!found || (assignmentId && !found.assignment?._id.equals(assignmentId))) return null;
  if (!(await ConsentRecord.hasActiveConsent(childId))) return null;
  const family = await Family.findById(found.child.familyId).select("parentId timeZone").lean();
  return family && { child: found.child, parentId: family.parentId, family };
}

/** The teacher, while the account is open. */
const activeTeacher = (id) =>
  User.findOne({ _id: id, role: "teacher", status: "active" }).select("name").lean();

// What the teacher still has to do before the lesson
const addLink = (meetingUrl) =>
  meetingUrl ? { en: "", ar: "" } : { en: " Add the Meet link now.", ar: " أضف رابط Meet الآن." };

/** The words of the parent's reminder. */
const parentTitle = (child) => ({
  en: `${child.name}'s lesson starts soon. Open it to join.`,
  ar: `درس ${child.name} سيبدأ قريبًا. افتحه للانضمام.`,
});

/** Adds the teacher's email to those to send. `kind` is "starting" or "started". */
async function emailTeacher(emails, kind, teacherId, reminderKey, lesson) {
  emails.push({
    userId: teacherId,
    kind,
    timeZone: await teacherZone(teacherId),
    reminderKey,
    lesson,
  });
}

/** A group session in the form of a lesson. */
const groupLesson = (session) => ({
  startsAt: session.startsAt,
  minutes: session.minutes,
  topic: session.title,
  meetingUrl: session.meetingUrl,
  group: true,
});

/** Reminds the parent and the teacher of a weekly lesson. */
export async function remindBooking(booking, window, emails) {
  const owner = await activeTeacher(booking.teacherId);
  if (!owner) return 0;
  const found = await familyOf(booking);
  if (!found) return 0;

  const about = {
    familyId: booking.familyId,
    childId: booking.childId,
    bookingId: booking._id,
    reminderKey: `${booking._id}:${window.startsAt.toISOString()}`,
  };
  const link = addLink(booking.meetingUrl);
  const topic = topicOf(booking, window.date);
  const parent = await remind({
    ...about,
    userId: found.parentId,
    title: parentTitle(found.child),
  });
  const lesson = {
    startsAt: window.startsAt,
    minutes: booking.minutes,
    topic,
    meetingUrl: booking.meetingUrl,
  };
  emails.push({
    userId: found.parentId,
    timeZone: familyZone(found.family),
    reminderKey: about.reminderKey,
    lesson: { ...lesson, teacherName: owner.name },
  });
  await emailTeacher(emails, "starting", booking.teacherId, about.reminderKey, {
    ...lesson,
    group: false,
  });
  const teacher = await remind({
    ...about,
    userId: booking.teacherId,
    title: {
      en: `Your lesson with ${found.child.name} starts soon.${link.en}`,
      ar: `درسك مع ${found.child.name} سيبدأ قريبًا.${link.ar}`,
    },
    // The lesson's topic, when the teacher wrote one
    ...(topic && { details: { en: topic, ar: topic } }),
  });
  return parent + teacher;
}

/** Reminds the parents and the teacher of a group session. */
export async function remindGroup(session, _window, emails) {
  const owner = await activeTeacher(session.teacherId);
  if (!owner) return 0;
  const seats = await GroupEnrollment.find({ sessionId: session._id, status: "active" }).lean();
  // Nobody is coming: nobody to remind
  if (seats.length === 0) return 0;

  let sent = 0;
  for (const seat of seats) {
    const found = await familyOf({ ...seat, teacherId: session.teacherId });
    if (!found) continue;
    // Two children of one family can be in the same session: one reminder for each
    const reminderKey = `${session._id}:${seat.childId}`;
    sent += await remind({
      userId: found.parentId,
      familyId: seat.familyId,
      childId: seat.childId,
      groupSessionId: session._id,
      reminderKey,
      title: parentTitle(found.child),
    });
    emails.push({
      userId: found.parentId,
      timeZone: familyZone(found.family),
      reminderKey,
      lesson: {
        teacherName: owner.name,
        startsAt: session.startsAt,
        minutes: session.minutes,
        topic: session.title,
        meetingUrl: session.meetingUrl,
      },
    });
  }
  await emailTeacher(
    emails,
    "starting",
    session.teacherId,
    String(session._id),
    groupLesson(session),
  );
  const link = addLink(session.meetingUrl);
  sent += await remind({
    userId: session.teacherId,
    groupSessionId: session._id,
    reminderKey: String(session._id),
    title: {
      en: `Your group session "${session.title}" starts soon.${link.en}`,
      ar: `جلسة المجموعة "${session.title}" ستبدأ قريبًا.${link.ar}`,
    },
  });
  return sent;
}

/** Tells the teacher that a weekly lesson has started. */
export async function startBooking(booking, window, emails) {
  if (!(await activeTeacher(booking.teacherId))) return 0;
  const found = await familyOf(booking);
  if (!found) return 0;
  const topic = topicOf(booking, window.date);
  const reminderKey = `start:${booking._id}:${window.startsAt.toISOString()}`;
  const link = addLink(booking.meetingUrl);
  const told = await remind({
    type: "lesson_started",
    familyId: booking.familyId,
    childId: booking.childId,
    bookingId: booking._id,
    reminderKey,
    userId: booking.teacherId,
    title: {
      en: `Your lesson with ${found.child.name} has started.${link.en}`,
      ar: `بدأ درسك مع ${found.child.name}.${link.ar}`,
    },
    ...(topic && { details: { en: topic, ar: topic } }),
  });
  await emailTeacher(emails, "started", booking.teacherId, reminderKey, {
    startsAt: window.startsAt,
    minutes: booking.minutes,
    topic,
    meetingUrl: booking.meetingUrl,
    group: false,
  });
  return told;
}

/** The same for a group session that somebody has a seat in. */
export async function startGroup(session, _window, emails) {
  if (!(await activeTeacher(session.teacherId))) return 0;
  if (!(await GroupEnrollment.exists({ sessionId: session._id, status: "active" }))) return 0;
  const reminderKey = `start:${session._id}`;
  const link = addLink(session.meetingUrl);
  const told = await remind({
    type: "lesson_started",
    userId: session.teacherId,
    groupSessionId: session._id,
    reminderKey,
    title: {
      en: `Your group session "${session.title}" has started.${link.en}`,
      ar: `بدأت جلسة المجموعة "${session.title}".${link.ar}`,
    },
  });
  await emailTeacher(emails, "started", session.teacherId, reminderKey, groupLesson(session));
  return told;
}
