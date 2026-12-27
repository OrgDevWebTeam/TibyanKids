// Which of the child's teachers reviews their recitations, and which their Arabic reading: the parent reads it and can choose
// another teacher the child already had a one-to-one session with.
import Child from "../../children/models/Child.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { SUBJECTS } from "../models/TeacherProfile.js";
import { reviewTeachers, teachersOf } from "../services/reviewTeacher.js";
import { activeTeachers, myActiveChild } from "../services/bookableTeachers.js";

/** Who can review this subject, and who does now. */
async function choiceFor(subject, childId, teachers) {
  const able = await teachersOf(
    subject,
    teachers.map(({ teacher }) => teacher._id),
  );
  const reviewers = await reviewTeachers([childId], subject);
  return {
    // null: no teacher of this subject yet, so any teacher of it who is free reviews
    reviewTeacherId: reviewers.get(String(childId)) ?? null,
    teachers: teachers
      .filter(({ teacher }) => able.includes(teacher._id))
      .map(({ teacher }) => ({ id: teacher._id, name: teacher.name ?? null })),
  };
}

/** Answers with the choice for each subject. */
async function answer(res, childId, teachers) {
  const subjects = {};
  for (const subject of SUBJECTS) subjects[subject] = await choiceFor(subject, childId, teachers);
  res.status(200).json({ status: "success", subjects });
}

/** GET /children/:id/review-teacher */
export async function getReviewTeacher(req, res) {
  const child = await myActiveChild(req);
  await answer(res, child._id, await activeTeachers(child._id));
}

/** PUT /children/:id/review-teacher: what waits for a review moves to the new teacher too. */
export async function saveReviewTeacher(req, res) {
  const child = await myActiveChild(req);
  const teacherId = String(req.body.teacherId);
  const subject = req.body.subject === "arabic" ? "arabic" : "quran";
  const teachers = await activeTeachers(child._id);
  if (!teachers.some(({ teacher }) => String(teacher._id) === teacherId)) {
    throw new AppError(404, "This child has no such teacher");
  }
  if ((await teachersOf(subject, [teacherId])).length === 0) {
    throw new AppError(409, "The teacher does not teach this subject");
  }
  await Child.updateOne({ _id: child._id }, { $set: { [`reviewTeachers.${subject}`]: teacherId } });
  await recordAudit({
    actor: req.user,
    action: "teacher.review_chosen",
    target: { type: "Child", id: child._id },
    meta: { reason: `${subject} teacher ${teacherId}` },
  });
  await answer(res, child._id, teachers);
}
