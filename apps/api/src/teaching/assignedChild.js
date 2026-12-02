// Security gate 2 (SEC-002, VAL-007): a teacher reaches a child only through an active assignment,
// and only while the child (not archived), the child's family and the assignment are all active. Every
// teacher request about a child goes through findAssignedChild, never through Child directly.
import mongoose from "mongoose";
import Child from "../Models/Child.js";
import Family from "../Models/Family.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import { recordAudit } from "../utils/audit.js";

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

export async function findAssignedChild(req, childId) {
  if (!mongoose.isValidObjectId(childId)) return null;
  const id = String(childId);

  const found = await assignedChildFor(req.user._id, id);
  if (found) return found;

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
  return null;
}
