// What happened in one week, for the parent's Weekly reports page: the XP on each planet, the active
// days, the family tasks done and not done, and what the teachers said. Worked out when the page is
// opened, so it has the week that is not over yet too. The saved report (weeklyInsights.js) comes on
// top of it once the week is finished.
import { settings } from "../../../shared/settings/platformSettings.js";
import SessionNote from "../../teaching/models/SessionNote.js";
import TeacherNote from "../../teaching/models/TeacherNote.js";
import User from "../../accounts/models/User.js";
import { voiceView } from "../../../shared/storage/voiceFiles.js";
import { readingText } from "../../arabic/services/arabicItems.js";
import { subjectOf } from "../../teaching/services/noteRules.js";
import { surahName } from "../../quran/services/quranProgress.js";
import { refreshTasks } from "../../tasks/services/scheduledTasks.js";
import { listTasks } from "../../tasks/services/taskService.js";
import { SUBMITTED } from "../../teaching/services/sessionDrafts.js";
import { dayOf } from "../../../shared/days.js";
import { weeklyPlanetXp } from "./planetXp.js";
import { collectWeeklyEvidence } from "./weeklyInsights.js";
import { weekOf, weekRange } from "../../../shared/weeks.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The family tasks given in the week, the first day's first. "Not yet" is not done. */
async function weekTasks(child, from) {
  const tasks = await listTasks(child, { week: from });
  return tasks
    .filter((item) => item.task)
    .map(({ id, status, childDoneAt, assignedAt, observation, forParent, story, task }) => ({
      id,
      title: { en: task.title, ar: task.arabicTitle },
      // What it says; a task from before its text was kept has only a description
      text: { en: task.text.en ?? task.description ?? null, ar: task.text.ar },
      forParent,
      // The story it came with, and what its author says to the parents about it
      story,
      domain: task.domain,
      assignedAt,
      done:
        Boolean(childDoneAt) || (status === "completed" && observation?.status !== "not_observed"),
      observation: observation?.status ?? null,
    }))
    .sort((a, b) => a.assignedAt - b.assignedAt);
}

/** What teachers said in the week, the newest first: recordings they checked, and lesson notes. */
async function weekReviews(child, range) {
  const mine = { childId: child._id, familyId: child.familyId };
  const when = { $gte: range.from, $lt: range.to };
  const [checked, notes] = await Promise.all([
    // Without a recording there was nothing to judge: the teacher only marked it seen
    TeacherNote.find({ ...mine, status: "closed", decidedAt: when, attemptId: { $ne: null } })
      .select(
        "source surah ayah stage itemCode attemptId decision comment voice decidedBy decidedAt",
      )
      .lean(),
    SessionNote.find({
      ...mine,
      ...SUBMITTED,
      $or: [{ sentAt: when }, { sentAt: null, createdAt: when }],
    })
      .select("teacherId text sentAt createdAt")
      .lean(),
  ]);
  const teachers = await User.find({
    _id: { $in: [...checked.map((n) => n.decidedBy), ...notes.map((n) => n.teacherId)] },
  })
    .select("name")
    .lean();
  // The name only: never a teacher's email
  const nameOf = new Map(teachers.map(({ _id, name }) => [String(_id), name ?? null]));

  return [
    ...checked.map((note) => ({
      id: note._id,
      kind: subjectOf(note.source),
      surah: note.surah ? surahName(note.surah) : null,
      ayah: note.ayah ?? null,
      text: note.itemCode ? readingText(note.stage, note.itemCode) : null,
      decision: note.decision,
      attemptId: note.attemptId,
      comment: note.comment ?? null,
      voice: voiceView(note.voice),
      teacherName: nameOf.get(String(note.decidedBy)) ?? null,
      at: note.decidedAt,
    })),
    ...notes.map((note) => ({
      id: note._id,
      kind: "session",
      surah: null,
      ayah: null,
      text: null,
      decision: null,
      attemptId: null,
      comment: note.text,
      voice: null,
      teacherName: nameOf.get(String(note.teacherId)) ?? null,
      at: note.sentAt ?? note.createdAt,
    })),
  ].sort((a, b) => b.at - a.at);
}

/** The week that starts on `from`, up to today when it is not over. */
export async function weekOverview(child, from, now = new Date()) {
  const { to } = weekOf(from);
  const today = dayOf(now, settings.timeZone);
  const current = today <= to;
  const last = current ? today : to;
  const days = (Date.parse(last) - Date.parse(from)) / DAY_MS + 1;

  // A task linked to a lesson is done once the child finished the lesson
  if (child.status === "active") await refreshTasks(child, now);

  const [xp, evidence, tasks, reviews] = await Promise.all([
    weeklyPlanetXp(child, last, days),
    collectWeeklyEvidence(child, from),
    weekTasks(child, from),
    weekReviews(child, weekRange(from)),
  ]);
  return {
    from,
    to,
    today,
    current,
    progress: xp.domains,
    dailyActivity: evidence.dailyActivity,
    tasks,
    reviews,
  };
}
