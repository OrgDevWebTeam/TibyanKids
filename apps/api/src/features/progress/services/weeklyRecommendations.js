import Content from "../../content/models/Content.js";
import Competency from "../models/Competency.js";
import TaskAssignment from "../../tasks/models/TaskAssignment.js";
import { selectTask, toTaskInput } from "../../tasks/services/selectTask.js";
import { forAge } from "../../tasks/services/contentLinking.js";
import { UNSCHEDULED } from "../../tasks/services/missionSchedule.js";

export async function selectWeeklyRecommendation(child, { now = new Date() } = {}) {
  if (!child.ageBand || child.status !== "active") {
    return [];
  }

  const scope = {
    childId: child._id,
    familyId: child.familyId,
  };

  const tasks = await Content.find({
    type: "task",
    status: "published",
    hidden: { $ne: true },
    ...forAge(child.ageBand),
    reviewedBy: { $exists: true, $ne: null },
    approvedAt: { $lte: now },
    ...UNSCHEDULED,
  }).lean();

  if (tasks.length === 0) return [];

  const competencyIds = [...new Set(tasks.flatMap((task) => task.competencies.map(String)))];

  const [competencies, recent, pending] = await Promise.all([
    Competency.find({
      _id: { $in: competencyIds },
    })
      .select("code")
      .lean(),

    TaskAssignment.find({
      ...scope,
      assignedAt: { $lte: now },
    })
      .sort({ assignedAt: -1 })
      .limit(20)
      .select("taskId")
      .lean(),

    TaskAssignment.find({
      ...scope,
      completedAt: null,
      expiresAt: { $gt: now },
    })
      .select("taskId")
      .lean(),
  ]);

  const codeById = new Map(
    competencies.map((competency) => [String(competency._id), competency.code]),
  );

  const pendingIds = new Set(pending.map((assignment) => String(assignment.taskId)));

  const candidates = tasks.filter((task) => !pendingIds.has(String(task._id)));

  const choice = selectTask({
    ageBand: child.ageBand,
    levels: {
      quran: child.quranLevel,
      arabic: child.arabicLevel,
    },
    tasks: candidates.map((task) => toTaskInput(task, codeById)),
    recentTaskIds: recent.map((assignment) => String(assignment.taskId)),
  });

  if (!choice.contentId) return [];

  const selected = candidates.find((task) => String(task._id) === choice.contentId);

  if (!selected) return [];

  return [
    {
      en: `Suggested family activity: ${selected.title}`.slice(0, 300),
      ar: `نشاط أسري مقترح: ${selected.arabic?.title || selected.title}`.slice(0, 300),
      contentId: selected._id,
      reasonRule: choice.reasonRule,
      rulesVersion: choice.rulesVersion,
    },
  ];
}
