// A platform admin gives a child a teacher, or ends it (BE-08). Both are written to the audit log
// in the same transaction as the change: no change without its audit event.
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import Booking from "../models/Booking.js";
import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupSession from "../models/GroupSession.js";
import Child from "../../children/models/Child.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import User from "../../accounts/models/User.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { mailCancelled, mailDeclined, mailLeft } from "../services/lessonMails.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { listAssignmentsQuery } from "../validation/teacherValidation.js";

/** An assignment as the admin sees it. */
const view = (assignment) => ({
  id: assignment._id,
  teacherId: assignment.teacherId,
  childId: assignment.childId,
  familyId: assignment.familyId,
  assignedBy: assignment.assignedBy,
  status: assignment.status,
  startedAt: assignment.startedAt,
  endedAt: assignment.endedAt,
});

/** Gives a child a teacher. */
export async function createAssignment(req, res) {
  const teacherId = String(req.body.teacherId);
  const childId = String(req.body.childId);

  const child = await Child.findOne({ _id: { $eq: childId } }).select("familyId status");
  if (!child || child.status === "archived") throw new AppError(404, "Child not found");
  if (child.status !== "active") {
    throw new AppError(409, "The child needs their parent's consent first");
  }

  try {
    const assignment = await inTransaction(async (session) => {
      // Serialize new assignments with role changes on the same teacher.
      const teacher = await User.updateOne(
        { _id: { $eq: teacherId }, role: "teacher", status: "active" },
        { $set: { updatedAt: new Date() } },
        { session },
      );
      if (!teacher.matchedCount) throw new AppError(404, "Teacher not found");
      const [made] = await TeacherAssignment.create(
        [{ teacherId, childId: child._id, familyId: child.familyId, assignedBy: req.user._id }],
        { session },
      );
      await recordAudit({
        actor: req.user,
        action: "teacher.assigned",
        target: { type: "Child", id: child._id },
        meta: { reason: `teacher ${teacherId}` },
        session,
      });
      return made;
    });
    res.status(201).json({ status: "success", assignment: view(assignment) });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, "This teacher already has this child");
    throw error;
  }
}

/** Ends an assignment and cancels its weekly bookings and group seats, together or not at all. */
export async function endAssignment(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(404, "Assignment not found");
  const id = String(req.params.id);

  const ended = await inTransaction(async (session) => {
    const now = new Date();
    const assignment = await TeacherAssignment.findOneAndUpdate(
      { _id: { $eq: id }, status: "active" },
      { $set: { status: "ended", endedAt: now } },
      { returnDocument: "after", session },
    );
    if (!assignment) return null;

    // Read first, to tell the parent and the teacher afterwards
    const bookings = await Booking.find({ assignmentId: assignment._id, status: "active" })
      .session(session)
      .lean();
    const cancelled = await Booking.updateMany(
      { assignmentId: assignment._id, status: "active" },
      { $set: { status: "cancelled", cancelledAt: now, cancelReason: "assignment_ended" } },
      { session },
    );
    // A seat taken before the child was assigned ends too, and no longer opens the child
    const theirs = await GroupSession.distinct("_id", {
      teacherId: assignment.teacherId,
    }).session(session);
    await GroupEnrollment.updateMany(
      { childId: assignment.childId, sessionId: { $in: theirs }, assignmentId: null },
      { $set: { assignmentId: assignment._id } },
      { session },
    );
    const seats = await GroupEnrollment.find({ assignmentId: assignment._id, status: "active" })
      .session(session)
      .lean();
    await GroupEnrollment.updateMany(
      { assignmentId: assignment._id, status: "active" },
      { $set: { status: "cancelled", cancelledAt: now } },
      { session },
    );
    await recordAudit({
      actor: req.user,
      action: "teacher.unassigned",
      target: { type: "Child", id: assignment.childId },
      meta: { reason: `teacher ${assignment.teacherId}` },
      session,
    });
    return { assignment, bookings, seats, bookingsCancelled: cancelled.modifiedCount };
  });

  if (!ended) {
    if (await TeacherAssignment.exists({ _id: { $eq: id } })) {
      throw new AppError(409, "This assignment has already ended");
    }
    throw new AppError(404, "Assignment not found");
  }
  res.status(200).json({
    status: "success",
    assignment: view(ended.assignment),
    bookingsCancelled: ended.bookingsCancelled,
  });
  await mailEnded(ended);
}

/** Emails about every session that ended with the assignment. Those already over are left out. */
async function mailEnded({ bookings, seats }) {
  try {
    for (const booking of bookings) {
      const pending = booking.approval === "pending";
      // A request nobody had answered: the parent hears that it was not accepted
      await (pending ? mailDeclined(booking) : mailCancelled(booking, { by: "team" }));
    }
    const sessions = await GroupSession.find({
      _id: { $in: seats.map((seat) => seat.sessionId) },
      status: "active",
      startsAt: { $gt: new Date() },
    }).lean();
    for (const session of sessions) {
      for (const seat of seats.filter(({ sessionId }) => sessionId.equals(session._id))) {
        await mailLeft(session, seat, "team");
      }
    }
  } catch (error) {
    console.error(`Emails for an ended assignment failed: ${error.message}`);
  }
}

/** The assignments, filtered. */
export async function listAssignments(req, res) {
  const query = listAssignmentsQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const filter = {};
  for (const [key, value] of Object.entries(query.data)) {
    filter[key] = { $eq: value };
  }

  const assignments = await TeacherAssignment.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(200)
    .lean();

  const [teachers, children] = await Promise.all([
    User.find({
      _id: { $in: assignments.map((a) => a.teacherId) },
    })
      .select("name")
      .lean(),

    Child.find({
      _id: { $in: assignments.map((a) => a.childId) },
    })
      .select("name")
      .lean(),
  ]);

  const teacherNames = new Map(teachers.map((teacher) => [String(teacher._id), teacher.name]));

  const childNames = new Map(children.map((child) => [String(child._id), child.name]));

  res.status(200).json({
    status: "success",
    assignments: assignments.map((assignment) => ({
      ...view(assignment),
      teacherName: teacherNames.get(String(assignment.teacherId)) ?? null,
      childName: childNames.get(String(assignment.childId)) ?? null,
    })),
  });
}
