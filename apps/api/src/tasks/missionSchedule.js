// When a mission shows (Ola's Add content · Schedule): a daily one every day from its start date, any
// other one only on its day. A task with no date shows whenever the task picker chooses it, as
// before. The day is the platform's (config/platformZone.js), not the server's.
import { platformZone } from "../config/platformZone.js";
import { dayOf } from "../summaries/days.js";

/** Today for the families, as YYYY-MM-DD, in the time zone an admin chose (or FAMILY_TIME_ZONE). */
export const familyDay = (now = new Date()) => dayOf(now, platformZone());

/** The Mongo filter for the tasks that show on this day (YYYY-MM-DD, worked out by the server). */
export function showsOnFilter(day) {
  return {
    $or: [
      { taskDate: null },
      { daily: true, taskDate: { $lte: day } },
      { daily: { $ne: true }, taskDate: day },
    ],
  };
}

/** The same test for one task that is already loaded. */
export function showsOn(task, day) {
  if (!task.taskDate) return true;
  return task.daily ? task.taskDate <= day : task.taskDate === day;
}
