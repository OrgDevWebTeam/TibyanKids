import config from "../config/env.js";
import Child from "../Models/Child.js";
import TaskAssignment from "../Models/TaskAssignment.js";
import { dayOf, addDays, startOfDay } from "../summaries/days.js";
import AppError from "../utils/AppError.js";
import { inTransaction } from "../utils/inTransaction.js";
import { tellTaskDone } from "./taskNotices.js";

const scope = (child) => ({ familyId: child.familyId, childId: child._id });
const total = 3;
const indicator = (eaten) => ({ eaten: Math.min(eaten, total), total });
export async function mealsFor(child, now = new Date(), session = null) {
  const zone = config.familyTimeZone;
  const date = dayOf(now, zone);
  const eaten = await TaskAssignment.countDocuments({
    ...scope(child),
    childDoneAt: { $gte: startOfDay(date, zone), $lt: startOfDay(addDays(date, 1), zone) },
  }).session(session);
  return indicator(eaten);
}

export async function doneTask(child, id) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new AppError(404, "Task not found");
  let newlyDone = null;
  const result = await inTransaction(async (session) => {
    newlyDone = null;
    const task = await TaskAssignment.findOne({ ...scope(child), _id: id }).session(session);
    if (!task) throw new AppError(404, "Task not found");
    if (!task.childDoneAt) {
      newlyDone = task;
      // Serialize the receipt count even when two different tasks finish together.
      const lock = await Child.updateOne(
        { _id: child._id, familyId: child.familyId, status: "active" },
        { $inc: { mealRevision: 1 } },
        { session },
      );
      if (!lock.matchedCount) throw new AppError(404, "Child not found");
      task.childDoneAt = new Date();
      const { eaten } = await mealsFor(child, task.childDoneAt, session);
      task.childDoneMeals = indicator(eaten + 1).eaten;
      await task.save({ session });
    }
    return { childDoneAt: task.childDoneAt, meals: indicator(task.childDoneMeals) };
  });
  // The parent is asked how it went (FR-NOT-001). A failure never fails the child's tap; a task
  // already observed needs no question.
  if (newlyDone && !newlyDone.completedAt) {
    await tellTaskDone(child, newlyDone).catch((error) =>
      console.error(`Task done notice for ${newlyDone._id} failed: ${error.message}`),
    );
  }
  return result;
}
