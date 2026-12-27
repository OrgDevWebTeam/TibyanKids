import WeeklyValue from "../models/WeeklyValue.js";
import TaskAssignment from "../../tasks/models/TaskAssignment.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { dayOf } from "../../../shared/days.js";
import { weekOf, weekRange } from "../../../shared/weeks.js";

/** The week's value, with the child's own tasks for it. */
export async function getWeeklyValue(child, week) {
  const now = new Date();

  const period = weekOf(week ?? dayOf(now, settings.timeZone));

  const value = await WeeklyValue.findOne({
    week: period.from,
  }).lean();

  if (!value) return null;

  const range = weekRange(period.from);

  const assignments = await TaskAssignment.find({
    childId: child._id,
    familyId: child.familyId,
    taskId: { $in: value.taskIds },
    assignedAt: {
      $gte: range.from,
      $lt: range.to,
      $lte: now,
    },
  })
    .select("taskId completedAt")
    .lean();

  const assigned = new Set(assignments.map((item) => String(item.taskId)));

  const completed = new Set(
    assignments
      .filter((item) => item.completedAt && item.completedAt < range.to && item.completedAt <= now)
      .map((item) => String(item.taskId)),
  );

  return {
    week: period.from,
    name: value.name,
    description: value.description ?? null,
    taskIds: [...assigned],
    totalTasks: assigned.size,
    completedTasks: completed.size,
  };
}
