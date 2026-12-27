import { getWeeklyValue } from "../../progress/services/weeklyValueService.js";
import { assertChildOpen } from "../../billing/services/planLimits.js";
import Child from "../../children/models/Child.js";
import TaskAssignment from "../models/TaskAssignment.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { rewardJustNow } from "../../progress/services/rewardService.js";
import {
  addTaskNote,
  finishSuggestion,
  observeTask,
  reflectOnTask,
} from "../services/taskService.js";
import { listTasks, taskAfterPlanet } from "../services/listTasks.js";
import AppError from "../../../shared/AppError.js";
import { auditIfOtherFamily } from "../../../shared/security/auditCrossFamily.js";
import { mealsFor } from "../services/taskMeals.js";
import { linksOf, refreshTasks, zoneOf } from "../services/scheduledTasks.js";
import { activeChild, findMyChild } from "../../../shared/security/findMyChild.js";
import { childTasksQuery, tasksQuery } from "../validation/taskValidation.js";
// The family loop endpoints (FR-FAM-001 to FR-FAM-003, API-005). Each action exists twice:
// under the child (/children/:id/tasks/...) and as the CRS paths (/tasks/...). Both end in the
// same service functions, so they behave the same.
//
// Another family's child or task is a 404, and is written to the audit log.

// The child in the URL (:id), if it belongs to the parent's family
async function childOfUrl(req) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  return child;
}

// A child by id (the ?childId= of GET /tasks), if it belongs to the parent's family
async function childById(req, childId) {
  // $eq makes sure the id is only ever compared as a value, never read as a query operator.
  const child = await Child.findOne({
    _id: { $eq: childId },
    familyId: req.family._id,
    status: { $ne: "archived" },
  });
  if (!child) {
    await auditIfOtherFamily(req, childId);
    throw new AppError(404, "Child not found");
  }
  await assertChildOpen(child._id, child.familyId);
  return child;
}

// The child of the task in the URL (:assignmentId), if the task belongs to the parent's family
async function childOfAssignment(req) {
  const assignment = await TaskAssignment.findOne({
    _id: { $eq: req.params.assignmentId },
  }).select("childId familyId");
  if (!assignment) throw new AppError(404, "Task not found");

  if (!assignment.familyId.equals(req.family._id)) {
    await auditIfOtherFamily(req, assignment.childId);
    throw new AppError(404, "Task not found");
  }
  const child = await Child.findOwned(assignment.childId, req.family._id)
    .where("status")
    .ne("archived");
  if (!child) throw new AppError(404, "Task not found");
  await assertChildOpen(child._id, child.familyId);
  return child;
}

// The task of the planet whose lesson the child just finished, or null
export async function getPlanetTask(req, res) {
  const child = await activeChild(req);
  // A task planned for today comes back first, and one linked to this lesson is now done
  const zone = await refreshTasks(child);
  res.json({
    status: "success",
    task: await taskAfterPlanet(child, req.body.domain, {
      zone,
      linksOf,
      lessonId: req.body.lessonId,
    }),
  });
}

/** Answers with the child's tasks, the week's value and the meals. */
async function sendTasks(res, child, week) {
  const zone = await refreshTasks(child);
  const [tasks, weeklyValue, meals] = await Promise.all([
    listTasks(child, { week, zone, linksOf }),
    getWeeklyValue(child, week),
    mealsFor(child, new Date(), { zone }),
  ]);

  res.json({
    status: "success",
    meals,
    count: tasks.length,
    tasks,
    weeklyValue,
  });
}

// 201 for a new observation, 200 when the same clientObservationId was already saved
async function sendObservation(res, child, { observation, evidence, duplicate }) {
  res.status(duplicate ? 200 : 201).json({
    status: "success",
    duplicate,
    observation: {
      id: observation._id,
      assignmentId: observation.assignmentId,
      status: observation.status,
      note: observation.note ?? null,
      createdAt: observation.createdAt,
    },
    evidenceRecorded: evidence.length,
    reward: await rewardJustNow(child),
  });
}

// 201 for a new reflection, 200 when the same choice was already saved
function sendReflection(res, { reflection, duplicate }) {
  res.status(duplicate ? 200 : 201).json({
    status: "success",
    duplicate,
    reflection: {
      id: reflection._id,
      assignmentId: reflection.assignmentId,
      choice: reflection.choice,
      createdAt: reflection.createdAt,
    },
  });
}

/** What the parent said about a task, from the request. */
const observationInput = async (req, child) => ({
  child,
  zone: await zoneOf(child),
  assignmentId: req.params.assignmentId,
  userId: req.user._id,
  // Only the three validated fields are picked: the body is never passed on as a whole
  status: req.body.status,
  note: req.body.note,
  clientObservationId: req.body.clientObservationId,
});

/** What the child said about a task, from the request. */
const reflectionInput = (req, child) => ({
  child,
  assignmentId: req.params.assignmentId,
  choice: req.body.choice,
});

// Under the child: /children/:id/tasks...
export async function listChildTasks(req, res) {
  const query = childTasksQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  await sendTasks(res, await childOfUrl(req), query.data.week);
}

/** The parent's answer about a child's task. */
export async function observeChildTask(req, res) {
  const child = await childOfUrl(req);
  await sendObservation(res, child, await observeTask(await observationInput(req, child)));
}

/** POST /children/:id/tasks/:assignmentId/done: the parent did what was suggested to them. */
export async function finishChildSuggestion(req, res) {
  const child = await childOfUrl(req);
  const { assignment, duplicate } = await finishSuggestion({
    child,
    assignmentId: req.params.assignmentId,
  });
  res.json({
    status: "success",
    duplicate,
    task: { id: assignment._id, status: "completed", completedAt: assignment.completedAt },
  });
}

/** The child's answer about their task. */
export async function reflectChildTask(req, res) {
  const child = await childOfUrl(req);
  sendReflection(res, await reflectOnTask(reflectionInput(req, child)));
}

// The CRS paths: /tasks?childId=..., /tasks/:assignmentId/observe, /tasks/:assignmentId/reflect
export async function listFamilyTasks(req, res) {
  const query = tasksQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  await sendTasks(res, await childById(req, query.data.childId), query.data.week);
}

/** The parent's answer, when only the task is in the address. */
export async function observeTaskById(req, res) {
  const child = await childOfAssignment(req);
  await sendObservation(res, child, await observeTask(await observationInput(req, child)));
}

/** The child's answer, when only the task is in the address. */
export async function reflectTaskById(req, res) {
  const child = await childOfAssignment(req);
  sendReflection(res, await reflectOnTask(reflectionInput(req, child)));
}

/** Adds the parent's later note, and answers with it. */
async function sendAdditionalNote(req, res, child) {
  const observation = await addTaskNote({
    child,
    assignmentId: req.params.assignmentId,
    userId: req.user._id,
    note: req.body.note,
  });

  res.json({
    status: "success",
    observation: {
      id: observation._id,
      assignmentId: observation.assignmentId,
      status: observation.status,
      note: observation.note ?? null,
      additionalNote: observation.additionalNote,
      additionalNoteAt: observation.additionalNoteAt,
    },
  });
}

/** The parent's later note about a child's task. */
export async function addChildTaskNote(req, res) {
  await sendAdditionalNote(req, res, await childOfUrl(req));
}

/** The parent's later note, when only the task is in the address. */
export async function addTaskNoteById(req, res) {
  await sendAdditionalNote(req, res, await childOfAssignment(req));
}
