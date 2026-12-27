// The days of the streak (Osama, 23/12): a day is done once every task given on it is done, on time or
// later. A day with no tasks neither lights the streak nor breaks it. Tasks are given when the family
// opens the app, so a day it was not opened is missed when the content admin had planned a task on it.
import Content from "../../content/models/Content.js";
import { addDays, dayOf } from "../../../shared/days.js";
import { forAge } from "./contentLinking.js";
import { daysOf } from "./missionSchedule.js";
import { canGive, forLevel } from "./scheduledTasks.js";
import { countedTasks } from "./taskMeals.js";

/** The days before today with a task planned for this child, since they joined. */
async function plannedDays(child, { zone, today }) {
  if (!child.ageBand) return [];
  const tasks = await Content.find({
    $and: [
      { type: "task", status: "published", hidden: { $ne: true }, starter: { $ne: true } },
      // A family task is a suggestion for the parent, not a task of the child's
      { $or: [{ domain: { $ne: null } }, { "link.kind": { $exists: true } }] },
      { $or: [{ "taskDates.0": { $exists: true } }, { taskDate: { $ne: null } }] },
      forAge(child.ageBand),
      forLevel(child),
    ],
  })
    .select("taskDates taskDate daily link publishedAt")
    .lean();

  const joined = dayOf(child.createdAt, zone);
  const days = new Set();
  for (const task of tasks) {
    const published = task.publishedAt ? dayOf(task.publishedAt, zone) : joined;
    const from = published > joined ? published : joined;
    const planned = daysOf(task);
    // An older daily task is on every day from its first one
    if (task.daily && !task.taskDates?.length) {
      const first = planned[0] > from ? planned[0] : from;
      planned.length = 0;
      for (let day = first; day < today; day = addDays(day, 1)) planned.push(day);
    }
    const past = planned.filter((day) => day >= from && day < today && !days.has(day));
    if (past.length === 0) continue;
    // A linked task the child could not get was not asked of them
    if (task.link?.kind && !(await canGive(task.link, child))) continue;
    past.forEach((day) => days.add(day));
  }
  return [...days];
}

/**
 * `done`: a Map of each day whose tasks are all done, to when the last of them was.
 * `missed`: a Set of the days before today with a task not done.
 */
export async function taskDays(child, { zone, now = new Date() }) {
  const today = dayOf(now, zone);
  const byDay = new Map();
  for (const task of await countedTasks(child)) {
    const day = dayOf(task.assignedAt, zone);
    byDay.set(day, [...(byDay.get(day) ?? []), task.childDoneAt ?? null]);
  }

  const done = new Map();
  const missed = new Set();
  for (const [day, times] of byDay) {
    if (times.every(Boolean)) done.set(day, new Date(Math.max(...times)));
    else if (day < today) missed.add(day);
  }
  for (const day of await plannedDays(child, { zone, today })) {
    if (!byDay.has(day)) missed.add(day);
  }
  return { done, missed };
}
