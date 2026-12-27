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

/**
 * The child's tasks, newest first, each with its status and what was said about it. `zone` is the
 * family's: `today` says whether a task was given on their day. `links` is what linked tasks open.
 */
export async function listTasks(
  child,
  { week, assignmentId, zone = platformZone(), linksOf } = {},
) {
  const filter = {
    childId: child._id,
    familyId: child.familyId,
    ...(assignmentId ? { _id: assignmentId } : {}),
  };

  if (week) {
    const { weekOf, weekRange } = await import("../../../shared/weeks.js");

    const period = weekOf(week);
    const range = weekRange(period.from);

    filter.assignedAt = {
      $gte: range.from,
      $lt: range.to,
    };
  }

  const query = TaskAssignment.find(filter).sort({ assignedAt: -1 });

  if (!week) {
    query.limit(50);
  }

  const assignments = await query.lean();

  if (assignments.length === 0) return [];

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

  const competencyIds = [
    ...new Set(tasks.flatMap((task) => (task.competencies ?? []).map(String))),
  ];

  const valueCompetencies = await Competency.find({
    _id: { $in: competencyIds },
    domain: "character",
    active: true,
  })
    .select("name")
    .lean();

  const valueById = new Map(valueCompetencies.map((item) => [String(item._id), item.name]));

  const taskById = new Map(tasks.map((m) => [String(m._id), m]));
  const observationById = new Map(observations.map((o) => [String(o.assignmentId), o]));
  const reflectionById = new Map(reflections.map((r) => [String(r.assignmentId), r]));

  const day = dayOf(new Date(), zone);
  const links = linksOf ? await linksOf(assignments) : new Map();

  // The newest day first, and in a day the order the content admin gave the tasks
  const order = (await orderOf(TASKS)) ?? [];
  const placeOf = ({ taskId }) => {
    const task = taskById.get(String(taskId));
    const at = order.indexOf(String(task?.rootId ?? taskId));
    return at === -1 ? order.length : at;
  };
  const stories = await storiesOf(assignments);
  // A task deactivated on Taxonomy is no longer asked for, nor one whose story is not live any more;
  // what was done stays in the history
  const shown = assignments.filter(
    (a) => a.completedAt || (!taskById.get(String(a.taskId))?.hidden && !storyIsOver(a, stories)),
  );
  const inOrder = shown
    .map((a) => ({ a, on: dayOf(a.assignedAt, zone), place: placeOf(a) }))
    .sort((x, y) => (x.on === y.on ? x.place - y.place : x.on < y.on ? 1 : -1))
    .map(({ a }) => a);

  return inOrder.map((a) => {
    const task = taskById.get(String(a.taskId));

    const values = [...new Set((task?.competencies ?? []).map(String))]
      .map((id) => valueById.get(id))
      .filter(Boolean);

    const value = !a.forParent && values.length === 1 ? values[0] : null;
    const story = a.storyRoot ? stories.get(String(a.storyRoot)) : null;
    const observation = observationById.get(String(a._id));
    const reflection = reflectionById.get(String(a._id));
    return {
      id: a._id,
      status: assignmentStatus(a),
      childDoneAt: a.childDoneAt ?? null,
      assignedAt: a.assignedAt,
      today: dayOf(a.assignedAt, zone) === day,
      expiresAt: a.expiresAt,
      completedAt: a.completedAt ?? null,
      reasonRule: a.reasonRule ?? null,
      // Done with this content; without it, a parent confirms the task
      link: links.get(String(a._id)) ?? null,
      // A suggestion for the parent, who marks it done; the child's screens leave it out
      forParent: Boolean(a.forParent),
      // The story it came with, and what its author says to the parents about it
      story: story
        ? {
            title: { en: story.title, ar: story.arabic?.title ?? null },
            notes: notesOf(story),
          }
        : null,
      task: task
        ? {
            id: task._id,
            // A lesson's own mission has its words on the lesson
            title: task.mission?.title?.en ?? task.title,
            description: task.description,
            // What the child does, as the content admin wrote it, in both languages
            text: {
              en: task.mission?.task?.en ?? task.taskText ?? null,
              ar: task.mission?.task?.ar ?? task.arabic?.taskText ?? null,
            },
            arabicTitle: task.mission?.title?.ar ?? task.arabic?.title ?? null,
            estimatedMinutes: task.estimatedMinutes,
            domain: a.forParent ? null : task.domain,
            level: task.level,
            value,
          }
        : null,
      observation: observation
        ? {
            status: observation.status,
            note: observation.note,
            additionalNote: observation.additionalNote ?? null,
            additionalNoteAt: observation.additionalNoteAt ?? null,
          }
        : null,
      reflection: reflection ? { choice: reflection.choice } : null,
    };
  });
}
