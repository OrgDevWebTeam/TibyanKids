// What the parent is told about home tasks (FR-NOT-001, design "13 · Notifications"):
// - task_done: the child finished a task, so the parent can say how it went (a pending
//   observation). Once per task.
// - task_reminder: the tasks still open, once a day at 07:30 in the family's time zone, unless the
//   parent turned the daily reminder off. A task the child already finished is left out: task_done
//   asked about it.
import Child from "../Models/Child.js";
import Content from "../Models/Content.js";
import Family from "../Models/Family.js";
import Notification from "../Models/Notification.js";
import TaskAssignment from "../Models/TaskAssignment.js";
import User from "../Models/User.js";
import { dayOf } from "../summaries/days.js";
import { familyZone } from "../utils/familyZone.js";

const MINUTE_MS = 60 * 1000;
// The design's time for "Both of today's missions are open"
export const REMINDER_TIME = "07:30";

/** Creates the notice once; a second call, or a second server, finds it there. */
async function tell(notice) {
  try {
    await Notification.create(notice);
    return 1;
  } catch (error) {
    if (error.code === 11000) return 0;
    throw error;
  }
}

const parentOf = async (familyId) => {
  const family = await Family.findById(familyId).select("parentId timeZone").lean();
  const parent = await User.findById(family?.parentId).select("preferences status").lean();
  return parent?.status === "active" ? { parent, family } : null;
};

// The notice's line holds 300 characters
const fit = (text) => (text.length > 300 ? `${text.slice(0, 299)}…` : text);

const finished = (child) =>
  child.gender === "female" ? `أنهت ${child.name} مهمة` : `أنهى ${child.name} مهمة`;

/** The child marked the task done. Gives back 1 when the parent was told now, else 0. */
export async function tellTaskDone(child, assignment) {
  const found = await parentOf(child.familyId);
  if (!found) return 0;
  const task = await Content.findById(assignment.taskId).select("title").lean();
  const title = task?.title ?? "";
  return tell({
    userId: found.parent._id,
    type: "task_done",
    familyId: child.familyId,
    childId: child._id,
    assignmentId: assignment._id,
    reminderKey: `task-done:${assignment._id}`,
    title: { en: `${child.name} finished a task`, ar: finished(child) },
    details: {
      en: fit(`${title} — tap to say how it went.`),
      ar: fit(`${title} — المسوا لتخبرونا كيف جرت.`),
    },
  });
}

/** "Tidy up together, then share a snack": the tasks' titles, as one line. */
function taskLine(titles) {
  const last = titles.at(-1);
  const rest = titles.slice(0, -1);
  return {
    en: fit(`${rest.length ? `${rest.join(", ")}, then ${last}` : last} — any time today.`),
    ar: fit(`${rest.length ? `${rest.join("، ")}، ثم ${last}` : last} — في أي وقت اليوم.`),
  };
}

function openTitle(name, count) {
  if (count === 1) return { en: `${name}: today's task is open`, ar: `${name}: مهمة اليوم متاحة` };
  if (count === 2) {
    return { en: `${name}: both of today's tasks are open`, ar: `${name}: مهمتا اليوم متاحتان` };
  }
  return { en: `${name}: ${count} tasks are open`, ar: `${name}: ${count} مهام متاحة` };
}

const localTime = (now, timeZone) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);

/** Sends the reminders that are due today and not sent yet. Gives back how many were sent. */
export async function sendTaskReminders(now = new Date()) {
  const open = await TaskAssignment.find({
    completedAt: null,
    childDoneAt: null,
    assignedAt: { $lte: now },
    expiresAt: { $gt: now },
  })
    .select("familyId childId taskId assignedAt")
    .sort({ assignedAt: 1 })
    .lean();

  const byChild = new Map();
  for (const assignment of open) {
    const key = String(assignment.childId);
    byChild.set(key, [...(byChild.get(key) ?? []), assignment]);
  }

  let sent = 0;
  for (const assignments of byChild.values()) {
    const { childId, familyId } = assignments[0];
    try {
      const found = await parentOf(familyId);
      if (!found || found.parent.preferences?.notifications?.dailyReminder === false) continue;
      const zone = familyZone(found.family);
      if (localTime(now, zone) < REMINDER_TIME) continue;
      const reminderKey = `tasks:${childId}:${dayOf(now, zone)}`;
      if (await Notification.exists({ userId: found.parent._id, reminderKey })) continue;
      const child = await Child.findOne({ _id: childId, familyId, status: "active" })
        .select("name")
        .lean();
      if (!child) continue;
      const tasks = await Content.find({ _id: { $in: assignments.map((a) => a.taskId) } })
        .select("title")
        .lean();
      const titleById = new Map(tasks.map((task) => [String(task._id), task.title]));
      const titles = assignments.map((a) => titleById.get(String(a.taskId))).filter(Boolean);
      sent += await tell({
        userId: found.parent._id,
        type: "task_reminder",
        familyId,
        childId,
        reminderKey,
        title: openTitle(child.name, assignments.length),
        ...(titles.length && { details: taskLine(titles) }),
      });
    } catch (error) {
      // Ids only in the log
      console.error(`Task reminder for child ${childId} failed: ${error.message}`);
    }
  }
  return sent;
}

async function runSafely() {
  try {
    await sendTaskReminders();
  } catch (error) {
    console.error(`Task reminders failed: ${error.message}`);
  }
}

// Every 15 minutes: a family's 07:30 is reached within that time, and a missed run is made up.
export function startTaskReminders() {
  runSafely();
  setInterval(runSafely, 15 * MINUTE_MS).unref();
}
