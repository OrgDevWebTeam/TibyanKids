import AppError from "../../../shared/AppError.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import TeacherAvailability from "../models/TeacherAvailability.js";
import User from "../../accounts/models/User.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";

/** The parent's child with active consent, or an error. */
export async function myActiveChild(req) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id))) {
    throw new AppError(403, "Active consent is required");
  }
  return child;
}

/** The child's active assignments whose teachers are active, with the teachers' names. */
export async function activeTeachers(childId) {
  const assignments = await TeacherAssignment.find({ childId, status: "active" })
    .sort({ startedAt: 1, _id: 1 })
    .lean();
  const teachers = await User.find({
    _id: { $in: assignments.map((a) => a.teacherId) },
    role: "teacher",
    status: "active",
  })
    .select("name")
    .lean();
  const byId = new Map(teachers.map((teacher) => [String(teacher._id), teacher]));
  return assignments
    .filter((assignment) => byId.has(String(assignment.teacherId)))
    .map((assignment) => ({ assignment, teacher: byId.get(String(assignment.teacherId)) }));
}

/** The teachers a parent can book: the child's own, and every active one with weekly hours. */
export async function bookableTeachers(childId) {
  const assigned = childId ? await activeTeachers(childId) : [];
  const mine = new Set(assigned.map(({ teacher }) => String(teacher._id)));
  const withHours = await TeacherAvailability.find({ "windows.0": { $exists: true } })
    .select("teacherId")
    .lean();
  const others = await User.find({
    _id: { $in: withHours.map((a) => a.teacherId).filter((id) => !mine.has(String(id))) },
    role: "teacher",
    status: "active",
  })
    .select("name")
    .sort({ name: 1 })
    .lean();
  return [...assigned, ...others.map((teacher) => ({ assignment: null, teacher }))];
}
