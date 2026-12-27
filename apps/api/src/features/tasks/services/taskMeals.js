// The pet's meals of a day: one for each task given to the child that day, so the content admin's
// tasks decide how many there are. Nobody presses "Done": a parent confirms a home task, and a linked
// task is done with its content.
import { platformZone } from "../../../shared/settings/platformZone.js";
import Child from "../../children/models/Child.js";
import Content from "../../content/models/Content.js";
import TaskAssignment from "../models/TaskAssignment.js";
import { dayOf, dayRange } from "../../../shared/days.js";
import AppError from "../../../shared/AppError.js";
import { storiesOf, storyIsOver } from "./storyTasks.js";

const scope = (child) => ({ familyId: child.familyId, childId: child._id });

/**
 * The tasks given to the child, with when each was given and done; `assignedAt` narrows them. As in
 * the child's list, an open task whose content or story was deactivated or removed is not asked for. What is
 * suggested to the parent is not the child's, so it is left out.
 */
export async function countedTasks(child, { assignedAt, session = null } = {}) {
  const given = await TaskAssignment.find({
    ...scope(child),
    forParent: { $ne: true },
    ...(assignedAt && { assignedAt }),
  })
    .select("taskId storyRoot assignedAt childDoneAt completedAt")
    .session(session)
    .lean();
  const open = given.filter((task) => !task.completedAt).map((task) => task.taskId);
  if (open.length === 0) return given;
  const shown = await Content.find({ _id: { $in: open }, hidden: { $ne: true } })
    .select("_id")
    .session(session)
    .lean();
  const ids = new Set(shown.map(({ _id }) => String(_id)));
  const stories = await storiesOf(given, session);
  return given.filter(
    (task) => task.completedAt || (ids.has(String(task.taskId)) && !storyIsOver(task, stories)),
  );
}

/** The meals of a day, by the day in the family's time zone: the tasks given on it, and those done. */
export async function mealsFor(
  child,
  now = new Date(),
  { session = null, zone = platformZone() } = {},
) {
  const { from, to } = dayRange(dayOf(now, zone), zone);
  const tasks = await countedTasks(child, { assignedAt: { $gte: from, $lt: to }, session });
  return { eaten: tasks.filter((task) => task.childDoneAt).length, total: tasks.length };
}

/**
 * The child has done this task: its receipt is written on the assignment, which the caller saves in
 * the same transaction. A task that already has one is left as it is. A task done late is a meal of
 * the day it was given.
 */
export async function feedPet(child, task, { at, zone, session }) {
  if (task.childDoneAt) return;
  // Serialize the receipt count even when two different tasks finish together.
  const lock = await Child.updateOne(
    { _id: child._id, familyId: child.familyId, status: "active" },
    { $inc: { mealRevision: 1 } },
    { session },
  );
  if (!lock.matchedCount) throw new AppError(404, "Child not found");
  const { eaten } = await mealsFor(child, task.assignedAt, { session, zone });
  task.childDoneAt = at;
  task.childDoneMeals = eaten + 1;
}
