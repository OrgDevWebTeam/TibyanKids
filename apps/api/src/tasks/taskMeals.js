import { settings } from "../config/platformSettings.js";
import Child from "../Models/Child.js";
import TaskAssignment from "../Models/TaskAssignment.js";
import { dayOf, addDays, startOfDay } from "../summaries/days.js";
import AppError from "../utils/AppError.js";
import { inTransaction } from "../utils/inTransaction.js";

const scope = (child) => ({ familyId: child.familyId, childId: child._id });
const total = 3;
const indicator = (eaten) => ({ eaten: Math.min(eaten, total), total });
export async function mealsFor(child, now = new Date(), session = null) {
  const zone = settings.timeZone;
  const date = dayOf(now, zone);
  const eaten = await TaskAssignment.countDocuments({
    ...scope(child),
    childDoneAt: { $gte: startOfDay(date, zone), $lt: startOfDay(addDays(date, 1), zone) },
  }).session(session);
  return indicator(eaten);
}

export async function doneTask(child, id) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new AppError(404, "Task not found");
  return inTransaction(async (session) => {
    const task = await TaskAssignment.findOne({ ...scope(child), _id: id }).session(session);
    if (!task) throw new AppError(404, "Task not found");
    if (!task.childDoneAt) {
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
}
