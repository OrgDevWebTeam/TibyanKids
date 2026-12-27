// The parent's daily reminder of the child's home tasks (FR-NOT-001, design "13 · Notifications"):
// one notice per child at 07:30 in the family's time zone, with the tasks still to do. It follows
// "Daily family-task reminder" in the parent's profile, read at the moment of sending.
import { isChildLocked } from "../../billing/services/planLimits.js";
import Child from "../../children/models/Child.js";
import Content from "../../content/models/Content.js";
import Family from "../../accounts/models/Family.js";
import Notification from "../../accounts/models/Notification.js";
import TaskAssignment from "../models/TaskAssignment.js";
import User from "../../accounts/models/User.js";
import { dayOf } from "../../../shared/days.js";
import { familyZone } from "../../../shared/familyZone.js";
import { expiryFor } from "./familyLoopRules.js";
import { settleLinkedTasks, tasksToGive } from "./scheduledTasks.js";
import { storiesOf, storyIsOver } from "./storyTasks.js";

const MINUTE_MS = 60 * 1000;
// The design's time. A run missed by a restart is made up until noon, never in the evening.
const REMIND_FROM = "07:30";
const REMIND_UNTIL = "12:00";

/** The time of day where the family lives. */
const localTime = (now, timeZone) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);

/** The tasks still to do today, oldest first, then the planned ones the child has not opened yet. */
async function openTasks(child, { zone, now }) {
  await settleLinkedTasks(child, { zone, now });
  const given = await TaskAssignment.find({
    childId: child._id,
    familyId: child.familyId,
    completedAt: null,
    childDoneAt: null,
    assignedAt: { $lte: now },
    expiresAt: { $gt: now },
  })
    .select("taskId storyRoot assignedAt")
    .sort({ assignedAt: 1, _id: 1 })
    .lean();
  // A story's task stays open with its story, but the family is reminded of it only as long as of
  // any other
  const stories = await storiesOf(given);
  const due = given.filter(
    (item) => !item.storyRoot || (!storyIsOver(item, stories) && expiryFor(item.assignedAt) > now),
  );
  const contents = await Content.find({
    _id: { $in: due.map((item) => item.taskId) },
    hidden: { $ne: true },
  })
    .select("title arabic.title")
    .lean();
  const byId = new Map(contents.map((task) => [String(task._id), task]));
  // Read only: the tasks themselves are given when the family opens them
  const planned = await tasksToGive(child, { zone, now });
  return [
    ...due.map((item) => byId.get(String(item.taskId))).filter(Boolean),
    ...planned.map(({ task }) => task),
  ];
}

const TITLES = {
  1: { en: "today's task is open", ar: "مهمة اليوم متاحة" },
  2: { en: "both of today's tasks are open", ar: "مهمتا اليوم متاحتان" },
};

/** The reminder's words, by how many tasks are open. */
function titleFor(name, count) {
  const words = TITLES[count] ?? {
    en: `${count} tasks are open today`,
    ar: count <= 10 ? `${count} مهام متاحة اليوم` : `${count} مهمة متاحة اليوم`,
  };
  return { en: `${name}: ${words.en}`, ar: `${name}: ${words.ar}` };
}

// The notice's line holds 300 characters
const fit = (text, end) =>
  text.length + end.length > 300 ? `${text.slice(0, 299 - end.length)}…${end}` : text + end;

/** "Tidy up together, then Share a snack — any time today." */
function detailsFor(tasks) {
  const line = (titles, comma, then) =>
    titles.length === 1
      ? titles[0]
      : `${titles.slice(0, -1).join(comma)}${then}${titles[titles.length - 1]}`;
  return {
    en: fit(
      line(
        tasks.map((task) => task.title),
        ", ",
        ", then ",
      ),
      " — any time today.",
    ),
    ar: fit(
      line(
        tasks.map((task) => task.arabic?.title || task.title),
        "، ",
        "، ثم ",
      ),
      " — في أي وقت اليوم.",
    ),
  };
}

/** Reminds the child's parent when it is time and they want it. Gives back 1 when sent, else 0. */
async function remind(child, now) {
  const family = await Family.findById(child.familyId).select("parentId timeZone").lean();
  const zone = familyZone(family);
  const time = localTime(now, zone);
  if (!family || time < REMIND_FROM || time >= REMIND_UNTIL) return 0;

  const parent = await User.findOne({ _id: family.parentId, status: "active" })
    .select("preferences.notifications.dailyReminder")
    .lean();
  // An account from before the switches has none saved, which means on
  if (!parent || parent.preferences?.notifications?.dailyReminder === false) return 0;

  const notice = { userId: parent._id, reminderKey: `tasks:${child._id}:${dayOf(now, zone)}` };
  if (await Notification.exists(notice)) return 0;
  // The family cannot open a child its plan has no place for
  if (await isChildLocked(child._id, child.familyId)) return 0;
  const tasks = await openTasks(child, { zone, now });
  if (tasks.length === 0) return 0;
  try {
    await Notification.create({
      ...notice,
      type: "task_reminder",
      familyId: child.familyId,
      childId: child._id,
      title: titleFor(child.name, tasks.length),
      details: detailsFor(tasks),
    });
    return 1;
  } catch (error) {
    // Another server sent it at the same moment
    if (error.code === 11000) return 0;
    throw error;
  }
}

/** Sends the reminders that are due and not sent yet. Gives back how many were sent. */
export async function sendTaskReminders(now = new Date()) {
  let sent = 0;
  for await (const child of Child.find({ status: "active" }).cursor()) {
    try {
      sent += await remind(child, now);
    } catch (error) {
      // Ids only in the log
      console.error(`Task reminder for child ${child._id} failed: ${error.message}`);
    }
  }
  return sent;
}

/** One run of the job; an error is only logged. */
async function runSafely() {
  try {
    await sendTaskReminders();
  } catch (error) {
    console.error(`Task reminders failed: ${error.message}`);
  }
}

// Every 15 minutes, so each time zone's 07:30 is reached
export function startTaskReminders() {
  runSafely();
  setInterval(runSafely, 15 * MINUTE_MS).unref();
}
