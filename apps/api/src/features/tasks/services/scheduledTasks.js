// Tasks the content admin plans (Add content · Task): on the days they picked, or once for a child who
// just joined (a starter task). They are given when the family opens the child's tasks, by the day in
// the family's own time zone, and each one once for each day.
//
// A task can be linked to content. Then nobody marks it: it is done once the child finishes that
// content. Every other task is confirmed by the parent (observeTask in taskService.js).
import { playable } from "../../content/services/planetCatalog.js";
import ArabicAttempt from "../../arabic/models/ArabicAttempt.js";
import Content from "../../content/models/Content.js";
import Family from "../../accounts/models/Family.js";
import Progress from "../../progress/models/Progress.js";
import QuranLesson from "../../quran/models/QuranLesson.js";
import TaskAssignment from "../models/TaskAssignment.js";
import { tracksOf } from "../../progress/services/tracks.js";
import { arabicStage } from "../../progress/services/arabicStage.js";
import { arabicItemsToday, todayStarts } from "../../arabic/controllers/arabicController.js";
import { finishedRoots, rootOf } from "../../content/services/finishedContent.js";
import { LEVEL_DOMAINS, levelOf } from "../../progress/services/childLevel.js";
import { dayOf, dayRange, startOfDay } from "../../../shared/days.js";
import { familyZone } from "../../../shared/familyZone.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { forAge, levelsOf } from "./contentLinking.js";
import { STARTER, scheduledFilter } from "./missionSchedule.js";
import { feedPet } from "./taskMeals.js";

export const SCHEDULED_REASON = "RULE_SCHEDULED";
export const STARTER_REASON = "RULE_STARTER";

/** The time zone the child's family lives in. */
export async function zoneOf(child) {
  return familyZone(await Family.findById(child.familyId).select("timeZone").lean());
}

/** The linked lesson or story as it is published now, among the ages of `filter`. */
const publishedItem = (link, filter = {}) =>
  Content.findOne({
    status: "published",
    hidden: { $ne: true },
    $and: [{ $or: [{ rootId: link.contentRoot }, { _id: link.contentRoot }] }, filter],
  })
    .select("rootId type domain level levels title arabic.title material video.status")
    .lean();

/** The linked lesson or story as this child can open it, or null when it is not for them. */
async function linkedItem(link, child) {
  const item = await publishedItem(link, forAge(child.ageBand));
  if (!item) return null;
  const levelled = item.type === "story" || LEVEL_DOMAINS.includes(item.domain);
  const levels = levelsOf(item);
  return levelled && levels.length > 0 && !levels.includes(levelOf(child)) ? null : item;
}

/**
 * Whether a linked task can be given: the child can open the content and has not finished it before.
 * The Quran and Arabic lessons of the day are for every child who is placed.
 */
export async function canGive(link, child) {
  if (link.kind === "quran") return (await tracksOf(child)).quranLevel !== null;
  if (link.kind === "arabic") return (await tracksOf(child)).arabicLevel !== null;
  const item = await linkedItem(link, child);
  if (!item || !playable(item)) return false;
  const finished = await finishedRoots({ childId: child._id, familyId: child.familyId });
  return !finished.has(rootOf(item));
}

/**
 * The tasks for the child's level: theirs, and those for every level. A task linked to a lesson or story
 * goes by that content's own level instead (linkedItem), which can change after the task was made.
 */
export const forLevel = (child) => ({
  $or: [{ level: null }, { level: levelOf(child) }, { "link.kind": "content" }],
});

/** The planned and starter tasks the child should have today and was not given yet. */
export async function tasksToGive(child, { zone, now = new Date() }) {
  if (!child.ageBand || child.status !== "active") return [];
  const day = dayOf(now, zone);
  const found = await Content.find({
    $and: [
      { type: "task", status: "published", hidden: { $ne: true } },
      forAge(child.ageBand),
      forLevel(child),
      scheduledFilter(day, child.createdAt),
    ],
  })
    .select("rootId starter link domain title arabic.title")
    .lean();
  if (found.length === 0) return [];

  const keyOf = (task) => (task.starter ? STARTER : day);
  const given = await TaskAssignment.find({
    childId: child._id,
    taskRoot: { $in: found.map(rootOf) },
    scheduleKey: { $in: [day, STARTER] },
  })
    .select("taskRoot scheduleKey")
    .lean();
  const known = new Set(given.map((item) => `${item.taskRoot}:${item.scheduleKey}`));

  const due = [];
  for (const task of found) {
    const scheduleKey = keyOf(task);
    if (known.has(`${rootOf(task)}:${scheduleKey}`)) continue;
    const link = task.link?.kind ? task.link : null;
    if (link && !(await canGive(link, child))) continue;
    due.push({ task, scheduleKey, link });
  }
  return due;
}

/** Gives the child today's planned tasks and, to a new child, the starter tasks. */
export async function giveScheduledTasks(child, { zone, now = new Date() }) {
  for (const { task, scheduleKey, link } of await tasksToGive(child, { zone, now })) {
    // On no planet: a suggestion for the parent, for this day only
    const forParent = !task.domain && !link;
    try {
      await TaskAssignment.create({
        familyId: child.familyId,
        childId: child._id,
        taskId: task._id,
        taskRoot: rootOf(task),
        scheduleKey,
        ...(link ? { link } : {}),
        ...(forParent ? { forParent, expiresAt: dayRange(dayOf(now, zone), zone).to } : {}),
        reasonRule: task.starter ? STARTER_REASON : SCHEDULED_REASON,
        assignedAt: now,
      });
    } catch (error) {
      // Given at the same moment by another request
      if (error.code !== 11000) throw error;
    }
  }
}

/** When the child finished what the task is linked to, or null when they have not yet. */
async function finishedAt(assignment, child, { zone, now }) {
  const { link, assignedAt } = assignment;
  const scope = { childId: child._id, familyId: child.familyId };
  const from = startOfDay(dayOf(assignedAt, zone), zone);

  if (link.kind === "quran") {
    const lesson = await QuranLesson.findOne({ ...scope, status: "done", doneAt: { $gte: from } })
      .sort({ doneAt: 1 })
      .select("doneAt")
      .lean();
    return lesson?.doneAt ?? null;
  }
  if (link.kind === "arabic") {
    // Something of the planet since the task was given, and nothing of today's portion left
    if (!(await ArabicAttempt.exists({ ...scope, createdAt: { $gte: from } }))) return null;
    const items = await arabicItemsToday(
      child,
      await arabicStage(child, { before: todayStarts() }),
    );
    return items.length > 0 && items.every((item) => item.finished) ? now : null;
  }
  const versions = await Content.distinct("_id", {
    $or: [{ rootId: link.contentRoot }, { _id: link.contentRoot }],
  });
  const progress = await Progress.findOne({
    ...scope,
    contentId: { $in: versions },
    status: "completed",
  })
    .sort({ completedAt: 1 })
    .select("completedAt")
    .lean();
  return progress?.completedAt ?? null;
}

/** Marks the linked tasks done whose content the child has finished, and feeds the pet for each. */
export async function settleLinkedTasks(child, { zone, now = new Date() }) {
  if (child.status !== "active") return;
  const open = await TaskAssignment.find({
    childId: child._id,
    familyId: child.familyId,
    "link.kind": { $exists: true },
    completedAt: null,
  });
  for (const assignment of open) {
    const at = await finishedAt(assignment, child, { zone, now });
    if (!at || at > assignment.expiresAt) continue;
    await inTransaction(async (session) => {
      const task = await TaskAssignment.findOne({ _id: assignment._id, completedAt: null }).session(
        session,
      );
      if (!task) return;
      task.completedAt = at;
      await feedPet(child, task, { at, zone, session });
      await task.save({ session });
    });
  }
}

/** Everything a child's list needs first: today's tasks given, and the linked ones checked. */
export async function refreshTasks(child, now = new Date()) {
  const zone = await zoneOf(child);
  await giveScheduledTasks(child, { zone, now });
  await settleLinkedTasks(child, { zone, now });
  return zone;
}

/** What each linked task opens, by assignment id: the planet, and the lesson or story in it. */
export async function linksOf(assignments) {
  const links = new Map();
  for (const { _id, link } of assignments) {
    if (!link?.kind) continue;
    // Named even after the child moved up a level, as finishing it can do
    const item = link.kind === "content" ? await publishedItem(link) : null;
    links.set(String(_id), {
      planet:
        link.kind !== "content"
          ? link.kind
          : item?.type === "story"
            ? "story"
            : (item?.domain ?? null),
      contentId: item?._id ?? null,
      title: item ? { en: item.title, ar: item.arabic?.title ?? null } : null,
    });
  }
  return links;
}
