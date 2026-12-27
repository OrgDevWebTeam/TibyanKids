// When a task shows (Add content · When): on each of the days the content admin picked, or once for a
// child who just joined (a starter task). A task with neither is given by the rules after a lesson or
// story, as before. A task from before several days could be picked has one taskDate, and `daily`
// repeats it every day from then.
import { platformZone } from "../../../shared/settings/platformZone.js";
import { dayOf } from "../../../shared/days.js";

/** The key of a starter task: given once, on no day of its own. */
export const STARTER = "starter";

/** Today for the families, as YYYY-MM-DD, in the time zone an admin chose (or FAMILY_TIME_ZONE). */
export const familyDay = (now = new Date()) => dayOf(now, platformZone());

/** The days a task has, whichever way it was saved. */
export const daysOf = (task) =>
  task.taskDates?.length ? [...task.taskDates] : task.taskDate ? [task.taskDate] : [];

/** Planned by the content admin, so the rules never pick it themselves. */
export const isScheduled = (task) => Boolean(task.starter) || daysOf(task).length > 0;

/** The Mongo filter for the tasks the rules may choose from: no day, no starter, no linked content. */
export const UNSCHEDULED = Object.freeze({
  taskDate: null,
  "taskDates.0": { $exists: false },
  starter: { $ne: true },
  "link.kind": { $exists: false },
});

/**
 * The Mongo filter for the planned tasks a child gets on this day (YYYY-MM-DD, worked out by the
 * server). A starter task is only for a child created after it was published.
 */
export function scheduledFilter(day, childCreatedAt) {
  return {
    $or: [
      { starter: { $ne: true }, taskDates: day },
      { starter: { $ne: true }, daily: true, taskDate: { $lte: day } },
      { starter: { $ne: true }, daily: { $ne: true }, taskDate: day },
      { starter: true, publishedAt: { $lte: childCreatedAt } },
    ],
  };
}
