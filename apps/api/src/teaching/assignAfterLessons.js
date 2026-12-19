// A child is assigned to a teacher once their first session together is over: a parent books any
// teacher, and only after a lesson has really been given does the teacher get the child as a
// student (My students, messages, reviews). Until then the booking alone lets the teacher reach
// the child, for its sessions only (src/teaching/assignedChild.js, bookedChildFor).
import Booking from "../Models/Booking.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import User from "../Models/User.js";
import { recordAudit } from "../utils/audit.js";
import { inTransaction } from "../utils/inTransaction.js";
import { dayOf } from "../summaries/days.js";
import { bookedChildFor } from "./assignedChild.js";
import { pastLessons } from "./pastLessons.js";

const MINUTE_MS = 60 * 1000;

/** Whether one lesson of the booking, after the teacher accepted it, is over by `now`. */
function hadALesson(booking, now) {
  const from = dayOf(booking.acceptedAt ?? booking.createdAt, booking.timeZone);
  const to = dayOf(now, booking.timeZone);
  return pastLessons(booking, { from, to, now }).some(
    ({ startsAt }) => !booking.acceptedAt || startsAt >= booking.acceptedAt,
  );
}

/**
 * Assigns the child of one booking to its teacher, or links the booking to the assignment the
 * child already has with them. Gives back true when the booking was linked.
 */
export async function assignAfterLesson(booking) {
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
        meta: { reason: `teacher ${booking.teacherId}, after the first session` },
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

/** Every accepted booking without an assignment whose first lesson is over. Gives back how many. */
export async function assignAfterLessons(now = new Date()) {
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
    if (!hadALesson(booking, now)) continue;
    try {
      if (await assignAfterLesson(booking)) assigned += 1;
    } catch (error) {
      // Two servers at the same moment: the other one made the assignment, the next run links it
      if (error.code !== 11000) throw error;
    }
  }
  return assigned;
}

async function runSafely() {
  try {
    await assignAfterLessons();
  } catch (error) {
    console.error(`Assigning after lessons failed: ${error.message}`);
  }
}

/** Checks every minute, so a child is a student of the teacher soon after the first lesson. */
export function startAssignAfterLessons() {
  void runSafely();
  setInterval(runSafely, MINUTE_MS).unref();
}
