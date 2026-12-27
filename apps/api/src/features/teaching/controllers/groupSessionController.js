// Group sessions (FE-08): a teacher plans one, and parents give their child a seat. A parent
// sees the sessions of every active teacher, also before they have a child. The seat they take lets
// that teacher see the child for the session, and nothing more (security gate 2). A family sees how
// many seats are left, never who has the others.
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import User from "../../accounts/models/User.js";
import Family from "../../accounts/models/Family.js";
import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupSession, { GROUP_LIMITS } from "../models/GroupSession.js";
import Notification from "../../accounts/models/Notification.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { lessonChildren, teacherView } from "../services/assignedChild.js";
import { teacherIsBusy } from "../services/busyTimes.js";
import { sessionWindow } from "../services/lessonRoom.js";
import { wasSeated } from "../services/groupSeats.js";
import { mailGroupCancelled } from "../services/lessonMails.js";
import { linkIsTaken, saveMeetingUrl } from "../services/meetingLink.js";
import { groupRecordings } from "./groupRecordingController.js";
import { tooLate } from "./lessonCancelController.js";
import { giveRoom } from "./lessonRoomController.js";
import { showRecording } from "./sessionRecordingController.js";

const MINUTE_MS = 60 * 1000;

const DAY_MS = 24 * 60 * MINUTE_MS;

// How far back the teacher's past sessions go, as for the weekly lessons
const PAST_DAYS = 28;

/** The error when another lesson has the link. */
const linkTaken = () =>
  new AppError(409, "This link is already used for another lesson. Make a new one", "link_taken");

/** The error when the session does not exist. */
export const notFound = () => new AppError(404, "Session not found");

/** The session's id from the address, or 404. */
export const sessionId = (req) => {
  if (!mongoose.isValidObjectId(req.params.sessionId)) throw notFound();
  return { $eq: String(req.params.sessionId) };
};

/** A group session as the app shows it. */
export const view = (session, taken) => ({
  id: session._id,
  title: session.title,
  description: session.description,
  subject: session.subject,
  ageBand: session.ageBand,
  startsAt: session.startsAt,
  endsAt: session.endsAt,
  minutes: session.minutes,
  seats: session.seats,
  seatsLeft: Math.max(0, session.seats - taken),
  hasMeetingLink: Boolean(session.meetingUrl),
  status: session.status,
});

/** The active seats of these sessions, by session id. */
export async function seatsOf(sessions) {
  const seats = await GroupEnrollment.find({
    sessionId: { $in: sessions.map((session) => session._id) },
    status: "active",
  }).lean();
  return Map.groupBy(seats, (seat) => String(seat.sessionId));
}

/** Gives the meeting link when the session's room is open. */
export const giveGroupRoom = (req, res, session) =>
  giveRoom(req, res, {
    window: sessionWindow(session),
    meetingUrl: session.meetingUrl,
    target: { type: "GroupSession", id: session._id },
  });

// ---- The teacher

/** The children of these seats whom the teacher may see now, for the names in their own sessions. */
async function childrenOf(teacherId, seats) {
  return new Map(
    (await lessonChildren(teacherId, seats)).map((child) => [
      String(child._id),
      teacherView(child),
    ]),
  );
}

/** The teacher's sessions, with who has a seat. */
async function teacherViews(teacherId, sessions) {
  const seats = await seatsOf(sessions);
  const children = await childrenOf(teacherId, [...seats.values()].flat());
  return sessions.map((session) => {
    const taken = seats.get(String(session._id)) ?? [];
    return {
      ...view(session, taken.length),
      meetingUrl: session.meetingUrl ?? null,
      children: taken.map((seat) => children.get(String(seat.childId))).filter(Boolean),
    };
  });
}

/** GET /teacher/group-sessions: the sessions that are not over, soonest first. */
export async function listMyGroupSessions(req, res) {
  const sessions = await GroupSession.find({
    teacherId: req.user._id,
    status: "active",
    endsAt: { $gt: new Date() },
  })
    .sort({ startsAt: 1 })
    .lean();
  const shown = await teacherViews(req.user._id, sessions);
  res.status(200).json({ status: "success", sessions: shown });
}

/** The teacher's group sessions of the last 28 days, with the children and the video. */
export async function listMyPastGroupSessions(req, res) {
  const now = new Date();
  const sessions = await GroupSession.find({
    teacherId: req.user._id,
    status: "active",
    endsAt: { $lte: now, $gt: new Date(now.getTime() - PAST_DAYS * DAY_MS) },
  })
    .sort({ startsAt: -1 })
    .lean();
  const ids = sessions.map((session) => session._id);
  const [seats, recordings] = await Promise.all([
    GroupEnrollment.find({ sessionId: { $in: ids } }).lean(),
    groupRecordings(ids),
  ]);
  const children = await childrenOf(req.user._id, seats);
  const bySession = Map.groupBy(seats, (seat) => String(seat.sessionId));
  res.status(200).json({
    status: "success",
    sessions: sessions.map((session) => {
      const id = String(session._id);
      // A child who left and came back has two seats
      const taken = new Set(
        (bySession.get(id) ?? [])
          .filter((seat) => wasSeated(seat, session))
          .map((seat) => String(seat.childId)),
      );
      const recording = recordings.get(id);
      return {
        ...view(session, taken.size),
        children: [...taken].map((childId) => children.get(childId)).filter(Boolean),
        recording: recording ? showRecording(recording) : null,
        // Until it is submitted; nothing to record when nobody had a seat
        needsRecording: taken.size > 0 && (!session.recordedAt || Boolean(recording?.draft)),
      };
    }),
  });
}

/** POST /teacher/group-sessions. 409: `time_taken`, or `link_taken` by another lesson. */
export async function createGroupSession(req, res) {
  const { title, description, subject, ageBand, startsAt, minutes, seats, meetingUrl } = req.body;
  if (startsAt <= new Date()) throw new AppError(400, "The session must start in the future");
  if (startsAt.getTime() > Date.now() + GROUP_LIMITS.daysAhead * DAY_MS) {
    throw new AppError(400, `Sessions can be planned ${GROUP_LIMITS.daysAhead} days ahead at most`);
  }
  const endsAt = new Date(startsAt.getTime() + minutes * MINUTE_MS);
  if (await teacherIsBusy(req.user._id, { startsAt, endsAt })) {
    throw new AppError(409, "You already have a lesson at this time", "time_taken");
  }
  if (await linkIsTaken(meetingUrl, { exceptId: null })) throw linkTaken();

  const session = await inTransaction(async (dbSession) => {
    // A concurrent role change must see the new group, or this request must fail.
    const teacher = await User.updateOne(
      { _id: req.user._id, role: "teacher", status: "active" },
      { $set: { updatedAt: new Date() } },
      { session: dbSession },
    );
    if (!teacher.matchedCount) throw new AppError(403, "Teacher access required");
    const [group] = await GroupSession.create(
      [
        {
          teacherId: req.user._id,
          title,
          description,
          subject,
          ageBand,
          startsAt,
          minutes,
          endsAt,
          seats,
          meetingUrl,
        },
      ],
      { session: dbSession },
    );
    return group;
  });
  const [shown] = await teacherViews(req.user._id, [session]);
  res.status(201).json({ status: "success", session: shown });
}

/** PUT /teacher/group-sessions/:sessionId/meeting-link */
export async function saveGroupMeetingLink(req, res) {
  const mine = { _id: sessionId(req), teacherId: req.user._id, status: "active" };
  const found = await GroupSession.findOne(mine).select("_id meetingUrl").lean();
  if (!found) throw notFound();

  const meetingUrl = String(req.body.url);
  if (await linkIsTaken(meetingUrl, { exceptId: found._id })) {
    throw linkTaken();
  }
  const session = await saveMeetingUrl(GroupSession, mine, found, meetingUrl);
  if (!session) throw notFound();
  const [shown] = await teacherViews(req.user._id, [session]);
  res.status(200).json({ status: "success", session: shown });
}

/** Cancels a group session until 15 minutes before, and tells every child's parent. */
export async function cancelGroupSession(req, res) {
  const id = sessionId(req);
  const found = await GroupSession.findOne({
    _id: id,
    teacherId: req.user._id,
    status: "active",
    startsAt: { $gt: new Date() },
  }).lean();
  if (!found) throw notFound();
  if (tooLate(res, found.startsAt, new Date())) return;

  const cancelled = await inTransaction(async (dbSession) => {
    const now = new Date();
    const session = await GroupSession.findOneAndUpdate(
      { _id: id, teacherId: req.user._id, status: "active", startsAt: { $gt: now } },
      { $set: { status: "cancelled", cancelledAt: now } },
      { returnDocument: "after", session: dbSession },
    );
    if (!session) return null;

    const seats = await GroupEnrollment.find({ sessionId: session._id, status: "active" })
      .session(dbSession)
      .lean();
    const families = await Family.find({ _id: { $in: seats.map((seat) => seat.familyId) } })
      .select("parentId")
      .session(dbSession)
      .lean();
    const parents = new Map(families.map((family) => [String(family._id), family.parentId]));
    const notices = seats
      .filter((seat) => parents.has(String(seat.familyId)))
      .map((seat) => ({
        userId: parents.get(String(seat.familyId)),
        familyId: seat.familyId,
        childId: seat.childId,
        type: "lesson_cancelled",
        groupSessionId: session._id,
        title: {
          en: `The teacher cancelled the group session "${session.title}".`,
          ar: `ألغى المعلم جلسة المجموعة "${session.title}".`,
        },
      }));
    if (notices.length > 0) {
      await Notification.create(notices, { session: dbSession, ordered: true });
    }
    await GroupEnrollment.updateMany(
      { sessionId: session._id, status: "active" },
      { $set: { status: "cancelled", cancelledAt: now } },
      { session: dbSession },
    );
    await recordAudit({
      actor: req.user,
      action: "group_session.cancelled",
      target: { type: "GroupSession", id: session._id },
      session: dbSession,
    });
    return { session, seats };
  });
  if (!cancelled) throw notFound();
  res.status(200).json({ status: "success", session: view(cancelled.session, 0) });
  await mailGroupCancelled(cancelled.session, cancelled.seats);
}

/** POST /teacher/group-sessions/:sessionId/room */
export async function teacherGroupRoom(req, res) {
  const session = await GroupSession.findOne({
    _id: sessionId(req),
    teacherId: req.user._id,
    status: "active",
  }).lean();
  if (!session) throw notFound();
  return giveGroupRoom(req, res, session);
}
