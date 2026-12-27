import { weekOf, weekRange } from "../../../shared/weeks.js";
import AppError from "../../../shared/AppError.js";
import Child from "../../children/models/Child.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { platformZone } from "../../../shared/settings/platformZone.js";
import { dayOf } from "../../../shared/days.js";
import ChildReflection from "../../children/models/ChildReflection.js";
import Competency from "../../progress/models/Competency.js";
import Content from "../../content/models/Content.js";
import TaskAssignment from "../models/TaskAssignment.js";
import ParentObservation from "../../children/models/ParentObservation.js";
import { assignmentStatus } from "./familyLoopRules.js";
import { notesOf, storiesOf, storyIsOver } from "./storyTasks.js";
import { TASKS } from "../../content/models/PlanetOrder.js";
import { orderOf } from "../../content/services/planetOrder.js";
import { LESSON_MISSION, assignTask, waitingTask } from "./assignTask.js";

/**
 * The task shown after a planet's lesson (FR-FAM-001): the newest task of the planet's domain that
 * the child still has to do, so it comes back as a reminder, or else a new one of that domain.
 * The mission of the lesson just finished (`lessonId`) comes before both.
 * Returns the task as listTasks shows it, or null when there is none to show.
 */
export async function taskAfterPlanet(child, domain, { lessonId, ...options } = {}) {
  if (lessonId) {
    const own = await TaskAssignment.findOne({
      childId: child._id,
      familyId: child.familyId,
      taskId: { $eq: String(lessonId) },
      scheduleKey: LESSON_MISSION,
      completedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .select("_id")
      .lean();
    if (own) return (await listTasks(child, { ...options, assignmentId: own._id }))[0] ?? null;
  }
  const id = await inTransaction(async (session) => {
    // The same lock as feedPet, so two requests at once cannot give two tasks
    const lock = await Child.updateOne(
      { _id: child._id, familyId: child.familyId, status: "active" },
      { $inc: { mealRevision: 1 } },
      { session },
    );
    if (!lock.matchedCount) throw new AppError(404, "Child not found");

    const waiting = await waitingTask(child, domain, session);
    return (waiting ?? (await assignTask(child, { domain, session })))?._id ?? null;
  });
  if (!id) return null;

  const [task] = await listTasks(child, { ...options, assignmentId: id });
  return task ?? null;
}

/** The newest 50 assignments of a child, or all those of `week`, or only `assignmentId`. */
function findAssignments(child, { week, assignmentId }) {
  const filter = {
    childId: child._id,
    familyId: child.familyId,
    ...(assignmentId ? { _id: assignmentId } : {}),
  };
  if (!week) return TaskAssignment.find(filter).sort({ assignedAt: -1 }).limit(50).lean();
  const range = weekRange(weekOf(week).from);
  filter.assignedAt = { $gte: range.from, $lt: range.to };
  return TaskAssignment.find(filter).sort({ assignedAt: -1 }).lean();
}

/** Documents by the text of one of their ids. */
const mapBy = (documents, key) => new Map(documents.map((doc) => [String(doc[key]), doc]));

/** What the tasks need from other collections, each in a map. */
async function detailsFor(assignments) {
  const ids = assignments.map((a) => a._id);
  const [tasks, observations, reflections] = await Promise.all([
    Content.find({ _id: { $in: assignments.map((a) => a.taskId) } })
      .select(
        "rootId title description taskText arabic mission estimatedMinutes domain level competencies hidden",
      )
      .lean(),
    ParentObservation.find({ assignmentId: { $in: ids } })
      .select("assignmentId status note additionalNote additionalNoteAt")
      .lean(),
    ChildReflection.find({ assignmentId: { $in: ids } })
      .select("assignmentId choice")
      .lean(),
  ]);
  const competencyIds = new Set(tasks.flatMap((task) => (task.competencies ?? []).map(String)));
  const values = await Competency.find({
    _id: { $in: [...competencyIds] },
    domain: "character",
    active: true,
  })
    .select("name")
    .lean();
  return {
    tasks: mapBy(tasks, "_id"),
    observations: mapBy(observations, "assignmentId"),
    reflections: mapBy(reflections, "assignmentId"),
    values: new Map(values.map((item) => [String(item._id), item.name])),
  };
}

/** The newest day first, and in a day the order the content admin gave the tasks. */
async function sortTasks(assignments, tasks, zone) {
  const order = (await orderOf(TASKS)) ?? [];
  const placeOf = ({ taskId }) => {
    const at = order.indexOf(String(tasks.get(String(taskId))?.rootId ?? taskId));
    return at === -1 ? order.length : at;
  };
  return assignments
    .map((a) => ({ a, on: dayOf(a.assignedAt, zone), place: placeOf(a) }))
    .sort((x, y) => (x.on === y.on ? x.place - y.place : x.on < y.on ? 1 : -1))
    .map(({ a }) => a);
}

/** The good manner a task practises, when it has exactly one and the child does it. */
function valueOf(assignment, task, values) {
  const ids = new Set((task?.competencies ?? []).map(String));
  const names = [...ids].map((id) => values.get(id)).filter(Boolean);
  return !assignment.forParent && names.length === 1 ? names[0] : null;
}

/** The task itself; a lesson's own mission has its words on the lesson. */
function showTask(assignment, task, values) {
  if (!task) return null;
  const { mission } = task;
  return {
    id: task._id,
    title: mission?.title?.en ?? task.title,
    description: task.description,
    // What the child does, as the content admin wrote it, in both languages
    text: {
      en: mission?.task?.en ?? task.taskText ?? null,
      ar: mission?.task?.ar ?? task.arabic?.taskText ?? null,
    },
    arabicTitle: mission?.title?.ar ?? task.arabic?.title ?? null,
    estimatedMinutes: task.estimatedMinutes,
    domain: assignment.forParent ? null : task.domain,
    level: task.level,
    value: valueOf(assignment, task, values),
  };
}

/** The story a task came with, and what its author says to the parents about it. */
function showStory(story) {
  if (!story) return null;
  return { title: { en: story.title, ar: story.arabic?.title ?? null }, notes: notesOf(story) };
}

/** What the parent said about a task. */
function showObservation(observation) {
  if (!observation) return null;
  const { status, note, additionalNote, additionalNoteAt } = observation;
  return {
    status,
    note,
    additionalNote: additionalNote ?? null,
    additionalNoteAt: additionalNoteAt ?? null,
  };
}

/**
 * The child's tasks, newest first, each with its status and what was said about it. `zone` is the
 * family's: `today` says whether a task was given on their day. `links` is what linked tasks open.
 */
export async function listTasks(
  child,
  { week, assignmentId, zone = platformZone(), linksOf } = {},
) {
  const assignments = await findAssignments(child, { week, assignmentId });
  if (assignments.length === 0) return [];

  const { tasks, observations, reflections, values } = await detailsFor(assignments);
  const today = dayOf(new Date(), zone);
  const links = linksOf ? await linksOf(assignments) : new Map();
  const stories = await storiesOf(assignments);
  // A task deactivated on Taxonomy is no longer asked for, nor one whose story is not live any more;
  // what was done stays in the history
  const shown = assignments.filter(
    (a) => a.completedAt || (!tasks.get(String(a.taskId))?.hidden && !storyIsOver(a, stories)),
  );

  return (await sortTasks(shown, tasks, zone)).map((a) => {
    const id = String(a._id);
    const reflection = reflections.get(id);
    return {
      id: a._id,
      status: assignmentStatus(a),
      childDoneAt: a.childDoneAt ?? null,
      assignedAt: a.assignedAt,
      today: dayOf(a.assignedAt, zone) === today,
      expiresAt: a.expiresAt,
      completedAt: a.completedAt ?? null,
      reasonRule: a.reasonRule ?? null,
      // Done with this content; without it, a parent confirms the task
      link: links.get(id) ?? null,
      // A suggestion for the parent, who marks it done; the child's screens leave it out
      forParent: Boolean(a.forParent),
      story: showStory(a.storyRoot ? stories.get(String(a.storyRoot)) : null),
      task: showTask(a, tasks.get(String(a.taskId)), values),
      observation: showObservation(observations.get(id)),
      reflection: reflection ? { choice: reflection.choice } : null,
    };
  });
}
