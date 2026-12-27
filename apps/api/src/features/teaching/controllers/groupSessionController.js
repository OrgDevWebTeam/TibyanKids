// Group sessions (FE-08): a teacher plans one, and parents give their child a seat. A parent
// sees the sessions of every active teacher, also before they have a child. The seat they take lets
// that teacher see the child for the session, and nothing more (security gate 2). A family sees how
// many seats are left, never who has the others.
import { holdFamily, limitsOfFamily, overLimit } from "../../billing/services/planLimits.js";
import { dayOf } from "../../../shared/days.js";
import { familyZone } from "../../../shared/familyZone.js";
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import User from "../../accounts/models/User.js";
import Family from "../../accounts/models/Family.js";
import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupSession, { GROUP_LIMITS } from "../models/GroupSession.js";
import Notification from "../../accounts/models/Notification.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { lessonChildren, seatedChildFor, teacherView } from "../services/assignedChild.js";
import { childIsBusy, teacherIsBusy } from "../services/busyTimes.js";
import { sessionWindow } from "../services/lessonRoom.js";
import { wasSeated } from "../services/groupSeats.js";
import { mailGroupCancelled, mailJoined, mailLeft } from "../services/lessonMails.js";
import { linkIsTaken, saveMeetingUrl } from "../services/meetingLink.js";
import { myActiveChild } from "./bookingController.js";
import { groupRecordings } from "./groupRecordingController.js";
import { tooLate } from "./lessonCancelController.js";
import { giveRoom } from "./lessonRoomController.js";
import { showRecording } from "./sessionRecordingController.js";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
// How far back the teacher's past sessions go, as for the weekly lessons
const PAST_DAYS = 28;

const linkTaken = () =>
  new AppError(409, "This link is already used for another lesson. Make a new one", "link_taken");

const notFound = () => new AppError(404, "Session not found");

const sessionId = (req) => {
  if (!mongoose.isValidObjectId(req.params.sessionId)) throw notFound();
  return { $eq: String(req.params.sessionId) };
};

const view = (session, taken) => ({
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
async function seatsOf(sessions) {
  const seats = await GroupEnrollment.find({
    sessionId: { $in: sessions.map((session) => session._id) },
    status: "active",
  }).lean();
  return Map.groupBy(seats, (seat) => String(seat.sessionId));
}

const giveGroupRoom = (req, res, session) =>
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

/**
 * GET /teacher/group-sessions/past: the sessions of the last 28 days that are over, newest first,
 * with the children who were in them, the video, and whether the teacher must still upload it.
 */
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

/**
 * PATCH /teacher/group-sessions/:sessionId/cancel: cancels a session until 15 minutes before it and tells
 * the parents of every child in it, together or not at all.
 */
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

// ---- The family

/** The sessions that are on and not over yet. */
const stillOn = () => ({ status: "active", endsAt: { $gt: new Date() } });

const teacherIsActive = (id) => User.exists({ _id: id, role: "teacher", status: "active" });

/** The sessions of active teachers as a family sees them, soonest first, with the seats left. */
async function shownToFamily(filter) {
  const found = await GroupSession.find({ ...stillOn(), ...filter })
    .sort({ startsAt: 1 })
    .lean();
  const teachers = await User.find({
    _id: { $in: found.map((session) => session.teacherId) },
    role: "teacher",
    status: "active",
  })
    .select("name")
    .lean();
  const names = new Map(teachers.map((teacher) => [String(teacher._id), teacher.name ?? null]));
  const sessions = found.filter((session) => names.has(String(session.teacherId)));
  const seats = await seatsOf(sessions);
  return sessions.map((session) => ({
    ...view(session, seats.get(String(session._id))?.length ?? 0),
    teacher: { id: session.teacherId, name: names.get(String(session.teacherId)) },
  }));
}

/**
 * GET /families/me/group-sessions: the sessions still to come, for every age, for a parent to look
 * at before they have a child. A seat is always a child's, so none can be taken from here.
 */
export async function listFamilyGroupSessions(_req, res) {
  const sessions = await shownToFamily({ startsAt: { $gt: new Date() } });
  res.status(200).json({ status: "success", sessions });
}

/** The ids of the sessions this child has a seat in. */
const seatsOfChild = (childId) =>
  GroupEnrollment.distinct("sessionId", { childId, status: "active" });

/**
 * GET /children/:id/group-sessions: the sessions the child may join or is in, soonest first, with
 * the seats left. A child who moved to the next age band keeps seeing the seats they have.
 */
export async function listChildGroupSessions(req, res) {
  const child = await myActiveChild(req);
  const mine = await seatsOfChild(child._id);
  const zone = familyZone(req.family);
  const [sessions, { groupSessions: most }, taken] = await Promise.all([
    shownToFamily({
      $or: [{ ageBand: { $in: [null, child.ageBand] } }, { _id: { $in: mine } }],
    }),
    limitsOfFamily(child.familyId),
    seatMonths(child._id, zone),
  ]);
  const seatsIn = (month) => taken.filter((other) => other === month).length;

  res.status(200).json({
    status: "success",
    sessions: sessions.map((session) => ({
      ...session,
      enrolled: mine.some((id) => id.equals(session.id)),
      // Whether the plan has a seat left for this child in that month
      inPlan: most === null || seatsIn(monthOf(session.startsAt, zone)) < most,
    })),
  });
}

const monthOf = (instant, timeZone) => dayOf(instant, timeZone).slice(0, 7);

/** The month of each seat this child has, where the family lives. */
async function seatMonths(childId, timeZone, dbSession = null) {
  const ids = await GroupEnrollment.distinct("sessionId", { childId, status: "active" }).session(
    dbSession,
  );
  const sessions = await GroupSession.find({ _id: { $in: ids }, status: "active" })
    .select("startsAt")
    .session(dbSession)
    .lean();
  return sessions.map((session) => monthOf(session.startsAt, timeZone));
}

/** POST /children/:id/group-sessions/:sessionId/enroll: the parent takes a seat for this child. */
export async function enrollChild(req, res) {
  const child = await myActiveChild(req);
  // Only a session for this child's age
  const found = await GroupSession.findOne({
    ...stillOn(),
    ageBand: { $in: [null, child.ageBand] },
    _id: sessionId(req),
  }).lean();
  if (!found || !(await teacherIsActive(found.teacherId))) throw notFound();
  if (found.startsAt <= new Date()) throw new AppError(409, "This session has already started");

  const seat = { sessionId: found._id, childId: child._id };
  if (await GroupEnrollment.exists({ ...seat, status: "active" })) {
    throw new AppError(409, "This child already has a seat");
  }
  if (await childIsBusy(child._id, found)) {
    throw new AppError(409, "This child already has a lesson at this time");
  }

  const { groupSessions: most } = await limitsOfFamily(child.familyId);
  let taken;
  try {
    taken = await inTransaction(async (dbSession) => {
      if (most !== null) {
        await holdFamily(child.familyId, dbSession);
        const zone = familyZone(req.family);
        const month = monthOf(found.startsAt, zone);
        const taken = await seatMonths(child._id, zone, dbSession);
        if (taken.filter((other) => other === month).length >= most)
          throw overLimit("The plan has no group session left that month");
      }
      // Touching the session makes two enrolments at the same moment wait for each other, so the
      // seats counted here are right and the last one is given once
      const session = await GroupSession.findOneAndUpdate(
        { _id: found._id, status: "active", startsAt: { $gt: new Date() } },
        { $inc: { changes: 1 } },
        { returnDocument: "after", session: dbSession },
      );
      if (!session) throw notFound();
      // Null for a teacher the child does not have
      const assignment = await TeacherAssignment.findOne({
        teacherId: found.teacherId,
        childId: child._id,
        status: "active",
      })
        .select("_id")
        .session(dbSession)
        .lean();

      const count = await GroupEnrollment.countDocuments({
        sessionId: session._id,
        status: "active",
      }).session(dbSession);
      if (count >= session.seats) throw new AppError(409, "This session is full");

      const [given] = await GroupEnrollment.create(
        [
          {
            ...seat,
            familyId: child.familyId,
            assignmentId: assignment?._id ?? null,
            enrolledBy: req.user._id,
          },
        ],
        { session: dbSession },
      );
      return { count: count + 1, seat: given };
    });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, "This child already has a seat");
    throw error;
  }
  res
    .status(201)
    .json({ status: "success", session: { ...view(found, taken.count), enrolled: true } });
  await mailJoined(found, taken.seat);
}

/**
 * PATCH /children/:id/group-sessions/:sessionId/leave: gives the seat back until 15 minutes
 * before, like a weekly lesson, and tells the teacher. Needs no consent.
 */
export async function leaveGroupSession(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  const mine = { sessionId: sessionId(req), childId: child._id, status: "active" };
  const seat = await GroupEnrollment.findOne(mine).lean();
  const session = seat && (await GroupSession.findById(seat.sessionId).lean());
  if (!session) throw notFound();
  if (tooLate(res, session.startsAt, new Date())) return;

  // The teacher may no longer see the child, when the consent was withdrawn: then no notice
  const known = await seatedChildFor(session.teacherId, seat);
  const left = await inTransaction(async (dbSession) => {
    const given = await GroupEnrollment.findOneAndUpdate(
      mine,
      { $set: { status: "cancelled", cancelledAt: new Date() } },
      { session: dbSession },
    );
    if (given && known) {
      await Notification.create(
        [
          {
            userId: session.teacherId,
            familyId: seat.familyId,
            childId: child._id,
            type: "lesson_cancelled",
            groupSessionId: session._id,
            title: {
              en: `${known.child.name} left the group session "${session.title}".`,
              ar: `${known.child.name}: أُلغي المقعد في جلسة المجموعة "${session.title}".`,
            },
          },
        ],
        { session: dbSession },
      );
    }
    return given;
  });
  if (!left) throw notFound();
  res.status(200).json({ status: "success" });
  await mailLeft(session, seat);
}

/** POST /children/:id/group-sessions/:sessionId/room: only for a child with a seat. */
export async function childGroupRoom(req, res) {
  const child = await myActiveChild(req);
  const id = sessionId(req);
  const seat = await GroupEnrollment.findOne({
    sessionId: id,
    childId: child._id,
    status: "active",
  }).lean();
  const session = seat && (await GroupSession.findOne({ ...stillOn(), _id: id }).lean());
  // The teacher must be active, and still have the child when the seat came with an assignment
  if (
    !session ||
    !(await teacherIsActive(session.teacherId)) ||
    !(await seatedChildFor(session.teacherId, seat))
  ) {
    throw notFound();
  }
  return giveGroupRoom(req, res, session);
}
