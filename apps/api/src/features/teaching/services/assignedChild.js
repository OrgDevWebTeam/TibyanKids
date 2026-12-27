// Security gate 2 (SEC-002, VAL-007): a teacher reaches a child only through an active assignment,
// or, for the sessions of one booking or for one group session, through that booking or the child's
// seat, and only while the child (consent) and the child's family are active. A child is assigned to a teacher when their first
// session together starts (assignAtStart.js); until then the booking is the only way in.
// Every teacher request about a child goes through findAssignedChild or findBookedChild, never
// through Child directly.
import mongoose from "mongoose";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import { recordAudit } from "../../../shared/security/audit.js";

/**
 * The few fields a teacher sees of a child (authorization review F2): no date of birth, photo,
 * gender, PIN or family details.
 */
export const teacherView = (child) => ({
  id: child._id,
  name: child.name,
  nickname: child.nickname ?? null,
  ageBand: child.ageBand ?? null,
  quranLevel: child.quranLevel ?? null,
  arabicLevel: child.arabicLevel ?? null,
});

/** The active children of these assignments whose families are active too. */
export async function reachableChildren(assignments) {
  const children = await Child.find({
    _id: { $in: assignments.map((a) => a.childId) },
    status: "active",
  });
  const activeFamilies = new Set(
    (
      await Family.find({ _id: { $in: children.map((c) => c.familyId) }, status: "active" })
        .select("_id")
        .lean()
    ).map((family) => String(family._id)),
  );
  return children.filter((child) => activeFamilies.has(String(child.familyId)));
}

/**
 * The children a teacher may see in their lessons: those assigned to them, and those of their
 * bookings (a child is assigned only when the first session starts) or of the seats in their group
 * sessions, each active with an active family.
 */
export async function lessonChildren(teacherId, bookings) {
  const assignments = await TeacherAssignment.find({ teacherId, status: "active" })
    .select("childId")
    .lean();
  // A booking opens its child only before the child is assigned (bookedChildFor)
  const unassigned = bookings.filter((booking) => !booking.assignmentId);
  return reachableChildren([...assignments, ...unassigned.map(({ childId }) => ({ childId }))]);
}

/**
 * The child in the URL if the teacher may see them now, or null. The caller answers 404 for null,
 * so a teacher cannot tell "not yours" from "does not exist". A refusal for a child who exists is
 * written to the audit log.
 */
/** The child and the assignment if this teacher may see the child now, or null. No audit. */
export async function assignedChildFor(teacherId, childId) {
  if (!mongoose.isValidObjectId(childId)) return null;
  const assignment = await TeacherAssignment.findOne({
    teacherId,
    childId: { $eq: String(childId) },
    status: "active",
  }).lean();
  const [child] = assignment ? await reachableChildren([assignment]) : [];
  return child ? { child, assignment } : null;
}

/**
 * The child of one of the teacher's own bookings, assigned to them yet or not: a booking gives the
 * teacher the child's limited view for its sessions only. `assignment` is the active one, or null.
 */
export async function bookedChildFor(teacherId, booking) {
  if (!booking || String(booking.teacherId) !== String(teacherId)) return null;
  const [child] = await reachableChildren([{ childId: booking.childId }]);
  if (!child) return null;
  const assignment = await TeacherAssignment.findOne({
    teacherId,
    childId: booking.childId,
    status: "active",
  }).lean();
  // Once the child was assigned for this booking, the booking alone no longer opens the child:
  // when the teacher no longer has them, neither does the booking
  if (booking.assignmentId && !assignment) return null;
  return { child, assignment };
}

/** The same for a seat in one of the teacher's group sessions. A seat never assigns the child. */
export const seatedChildFor = (teacherId, seat) =>
  bookedChildFor(teacherId, seat && { ...seat, teacherId });

/** As bookedChildFor, for a request: a refusal for a child who exists is audited. */
export async function findBookedChild(req, booking) {
  const found = await bookedChildFor(req.user._id, booking);
  if (found) return found;
  if (booking) await auditRefusal(req, String(booking.childId));
  return null;
}

export async function findAssignedChild(req, childId) {
  if (!mongoose.isValidObjectId(childId)) return null;
  const id = String(childId);

  const found = await assignedChildFor(req.user._id, id);
  if (found) return found;
  await auditRefusal(req, id);
  return null;
}

export async function auditRefusal(req, id) {
  try {
    if (await Child.exists({ _id: { $eq: id } })) {
      await recordAudit({
        actor: req.user,
        action: "access.denied",
        result: "denied",
        target: { type: "Child", id },
        meta: { reason: `${req.method} ${req.baseUrl}`.slice(0, 200) },
      });
    }
  } catch (error) {
    // A failed audit write must never change the answer
    console.error("Failed to record audit event:", error.message);
  }
}
