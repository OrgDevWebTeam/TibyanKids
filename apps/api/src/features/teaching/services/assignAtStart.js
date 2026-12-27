// A child is assigned to a teacher the moment their first session together starts (Mohammad,
// 2026-12-25): a parent books any teacher, and from the start of the lesson the teacher has the child as a
// student (My students, messages, reviews). Until then the booking alone lets the teacher reach
// the child, for its sessions only (src/features/teaching/services/assignedChild.js, bookedChildFor).
import Booking from "../models/Booking.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import User from "../../accounts/models/User.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { dayOf } from "../../../shared/days.js";
import { bookedChildFor } from "./assignedChild.js";
import { startedLessons } from "./pastLessons.js";

const MINUTE_MS = 60 * 1000;

/** Whether one lesson of the booking has started by `now`; one over before the accept is none. */
function hasStarted(booking, now) {
  const from = dayOf(booking.acceptedAt ?? booking.createdAt, booking.timeZone);
  const to = dayOf(now, booking.timeZone);
  return startedLessons(booking, { from, to, now }).some(
    ({ endsAt }) => !booking.acceptedAt || endsAt > booking.acceptedAt,
  );
}

/**
 * Assigns the child of one booking to its teacher, or links the booking to the assignment the
 * child already has with them. Gives back true when the booking was linked.
 */
export async function assignStudent(booking) {
  const found = await bookedChildFor(booking.teacherId, booking);
  if (!found) return false;
  if (!(await User.exists({ _id: booking.teacherId, role: "teacher", status: "active" }))) {
    return false;
  }

  return inTransaction(async (session) => {
    let assignment = await TeacherAssignment.findOne({
      teacherId: booking.teacherId,
      childId: booking.childId,
      status: "active",
    }).session(session);
    if (!assignment) {
      [assignment] = await TeacherAssignment.create(
        [
          {
            teacherId: booking.teacherId,
            childId: booking.childId,
            familyId: booking.familyId,
            // The parent asked for the teacher by booking them
            assignedBy: booking.bookedBy,
          },
        ],
        { session },
      );
      await recordAudit({
        action: "teacher.assigned",
        target: { type: "Child", id: booking.childId },
        meta: { reason: `teacher ${booking.teacherId}, at the first session` },
        session,
      });
    }
    const linked = await Booking.updateOne(
      { _id: booking._id, assignmentId: null },
      { $set: { assignmentId: assignment._id } },
      { session },
    );
    return linked.modifiedCount === 1;
  });
}

/** Every accepted booking without an assignment whose first lesson has started. Gives back how many. */
export async function assignStartedLessons(now = new Date()) {
  const bookings = await Booking.find({
    assignmentId: null,
    approval: { $ne: "pending" },
    // A lesson given before a cancel still counts
    $or: [
      { status: "active" },
      { cancelledAt: { $gt: new Date(now.getTime() - 8 * 24 * 60 * MINUTE_MS) } },
    ],
  }).lean();
  let assigned = 0;
  for (const booking of bookings) {
    if (!hasStarted(booking, now)) continue;
    try {
      if (await assignStudent(booking)) assigned += 1;
    } catch (error) {
      // Two servers at the same moment: the other one made the assignment, the next run links it
      if (error.code !== 11000) throw error;
    }
  }
  return assigned;
}

async function runSafely() {
  try {
    await assignStartedLessons();
  } catch (error) {
    console.error(`Assigning students failed: ${error.message}`);
  }
}

/** Checks now and as each minute begins: lessons start on a minute, so the child is assigned then. */
export function startAssigningStudents() {
  void runSafely();
  const next = () => {
    setTimeout(
      () => {
        void runSafely();
        next();
      },
      // A little into the minute, so the timer never fires just before it
      MINUTE_MS - (Date.now() % MINUTE_MS) + 50,
    ).unref();
  };
  next();
}
