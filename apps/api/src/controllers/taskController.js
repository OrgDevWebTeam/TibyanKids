import { getWeeklyValue } from "../tasks/weeklyValueService.js";
import Child from "../Models/Child.js";
import TaskAssignment from "../Models/TaskAssignment.js";
import { invalidInput } from "../middlewares/validate.js";
import { rewardJustNow } from "../rewards/rewardService.js";
import {
  addTaskNote,
  listTasks,
  observeTask,
  reflectOnTask,
  taskAfterPlanet,
} from "../tasks/taskService.js";
import AppError from "../utils/AppError.js";
import { auditIfOtherFamily } from "../utils/auditCrossFamily.js";
import { doneTask, mealsFor } from "../tasks/taskMeals.js";
import { activeChild, findMyChild } from "../utils/findMyChild.js";
import { childTasksQuery, tasksQuery } from "../validations/taskValidation.js";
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
  return child;
}

export async function markTaskDone(req, res) {
  const child = await activeChild(req);
  res.json(await doneTask(child, req.params.assignmentId));
}

// The task of the planet whose lesson the child just finished, or null
export async function getPlanetTask(req, res) {
  const child = await activeChild(req);
  res.json({ status: "success", task: await taskAfterPlanet(child, req.body.domain) });
}

async function sendTasks(res, child, week) {
  const [tasks, weeklyValue, meals] = await Promise.all([
    listTasks(child, { week }),
    getWeeklyValue(child, week),
    mealsFor(child),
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

const observationInput = (req, child) => ({
  child,
  assignmentId: req.params.assignmentId,
  userId: req.user._id,
  // Only the three validated fields are picked: the body is never passed on as a whole
  status: req.body.status,
  note: req.body.note,
  clientObservationId: req.body.clientObservationId,
});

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

export async function observeChildTask(req, res) {
  const child = await childOfUrl(req);
  await sendObservation(res, child, await observeTask(observationInput(req, child)));
}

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

export async function observeTaskById(req, res) {
  const child = await childOfAssignment(req);
  await sendObservation(res, child, await observeTask(observationInput(req, child)));
}

export async function reflectTaskById(req, res) {
  const child = await childOfAssignment(req);
  sendReflection(res, await reflectOnTask(reflectionInput(req, child)));
}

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

export async function addChildTaskNote(req, res) {
  await sendAdditionalNote(req, res, await childOfUrl(req));
}

export async function addTaskNoteById(req, res) {
  await sendAdditionalNote(req, res, await childOfAssignment(req));
}
