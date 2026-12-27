import { holdFamily, limitsOfFamily, overLimit } from "../../billing/services/planLimits.js";
import { dayOf } from "../../../shared/days.js";
import { familyZone } from "../../../shared/familyZone.js";
import AppError from "../../../shared/AppError.js";
import User from "../../accounts/models/User.js";
import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupSession from "../models/GroupSession.js";
import Notification from "../../accounts/models/Notification.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { seatedChildFor } from "../services/assignedChild.js";
import { childIsBusy } from "../services/busyTimes.js";
import { mailJoined, mailLeft } from "../services/lessonMails.js";
import { myActiveChild } from "../services/bookableTeachers.js";
import { tooLate } from "./lessonCancelController.js";
import { notFound, sessionId, view, seatsOf, giveGroupRoom } from "./groupSessionController.js";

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

/** Refuses a seat over the plan's group sessions of that month, with the family held. */
async function assertSeatInPlan(found, child, family, dbSession) {
  const { groupSessions: most } = await limitsOfFamily(child.familyId);
  if (most === null) return;
  await holdFamily(child.familyId, dbSession);
  const zone = familyZone(family);
  const month = monthOf(found.startsAt, zone);
  const months = await seatMonths(child._id, zone, dbSession);
  if (months.filter((other) => other === month).length >= most) {
    throw overLimit("The plan has no group session left that month");
  }
}

/** Gives the child a seat while there is one left; gives back the seat and how many are taken. */
async function takeSeat(found, child, req) {
  try {
    return await inTransaction(async (dbSession) => {
      await assertSeatInPlan(found, child, req.family, dbSession);
      // Touching the session makes two enrolments at the same moment wait for each other, so the
      // seats counted here are right and the last one is given once
      const session = await GroupSession.findOneAndUpdate(
        { _id: found._id, status: "active", startsAt: { $gt: new Date() } },
        { $inc: { changes: 1 } },
        { returnDocument: "after", session: dbSession },
      );
      if (!session) throw notFound();
      const assignment = await TeacherAssignment.findOne({
        teacherId: found.teacherId,
        childId: child._id,
        status: "active",
      })
        .select("_id")
        .session(dbSession)
        .lean();
      const taken = { sessionId: session._id, status: "active" };
      const count = await GroupEnrollment.countDocuments(taken).session(dbSession);
      if (count >= session.seats) throw new AppError(409, "This session is full");

      const seat = {
        sessionId: found._id,
        childId: child._id,
        familyId: child.familyId,
        // Null for a teacher the child does not have
        assignmentId: assignment?._id ?? null,
        enrolledBy: req.user._id,
      };
      const [given] = await GroupEnrollment.create([seat], { session: dbSession });
      return { count: count + 1, seat: given };
    });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, "This child already has a seat");
    throw error;
  }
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

  const taken = await takeSeat(found, child, req);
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
