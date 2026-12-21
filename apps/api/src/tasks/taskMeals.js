// The pet eats once for each task the child has done, up to three a day. Nobody presses "Done": a
// parent confirms a home task, and a linked task is done with its content.
import { platformZone } from "../config/platformZone.js";
import Child from "../Models/Child.js";
import TaskAssignment from "../Models/TaskAssignment.js";
import { dayOf, addDays, startOfDay } from "../summaries/days.js";
import AppError from "../utils/AppError.js";

const scope = (child) => ({ familyId: child.familyId, childId: child._id });
const total = 3;
const indicator = (eaten) => ({ eaten: Math.min(eaten, total), total });

/** Today's meals, by the day in the family's time zone. */
export async function mealsFor(
  child,
  now = new Date(),
  { session = null, zone = platformZone() } = {},
) {
  const date = dayOf(now, zone);
  const eaten = await TaskAssignment.countDocuments({
    ...scope(child),
    childDoneAt: { $gte: startOfDay(date, zone), $lt: startOfDay(addDays(date, 1), zone) },
  }).session(session);
  return indicator(eaten);
}

/**
 * The child has done this task: its receipt is written on the assignment, which the caller saves in
 * the same transaction. A task that already has one is left as it is.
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
  const { eaten } = await mealsFor(child, at, { session, zone });
  task.childDoneAt = at;
  task.childDoneMeals = indicator(eaten + 1).eaten;
}
