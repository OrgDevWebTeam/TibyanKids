import Progress from "../models/Progress.js";
import StoryTask from "../../tasks/models/StoryTask.js";
import Content from "../../content/models/Content.js";
import Competency from "../models/Competency.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { dayOf, addDays } from "../../../shared/days.js";
import { weekOf, weekRange } from "../../../shared/weeks.js";

// Completion is evidence of story participation, not of a selected answer.
export async function storyParticipation(child, now = new Date()) {
  const current = weekRange(weekOf(dayOf(now, settings.timeZone)).from);
  const previous = weekRange(addDays(weekOf(dayOf(now, settings.timeZone)).from, -7));
  const progress = await Progress.find({
    childId: child._id,
    familyId: child.familyId,
    status: "completed",
    completedAt: { $gte: previous.from, $lte: now },
  })
    .select("contentId completedAt")
    .lean();
  if (!progress.length) return null;
  const packages = await StoryTask.find({
    storyId: { $in: progress.map((p) => p.contentId) },
    status: { $in: ["published", "archived"] },
    "challenge.prompt": { $type: "string", $ne: "" },
    "challenge.options.1": { $exists: true },
  })
    .select("storyId publishedAt")
    .lean();
  const byStory = new Map(packages.map((p) => [String(p.storyId), p]));
  const eligible = progress.filter((p) => {
    const pack = byStory.get(String(p.contentId));
    return pack?.publishedAt && pack.publishedAt <= p.completedAt;
  });
  const thisWeek = eligible.filter((p) => p.completedAt >= current.from);
  if (!thisWeek.length) return null;
  const lastWeek = eligible.filter((p) => p.completedAt < current.from);
  const stories = await Content.find({
    _id: { $in: thisWeek.map((p) => p.contentId) },
    type: "story",
  })
    .select("domain competencies")
    .lean();
  if (!stories.length) return null;
  const counts = new Map();
  for (const story of stories) counts.set(story.domain, (counts.get(story.domain) ?? 0) + 1);
  const domain = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  const ids = [
    ...new Set(
      stories.filter((s) => s.domain === domain).flatMap((s) => s.competencies.map(String)),
    ),
  ];
  const skill =
    ids.length === 1
      ? await Competency.findOne({ _id: ids[0], domain, active: true }).select("name").lean()
      : null;
  const count = thisWeek.length;
  return {
    line: {
      en: `Completed ${count} ${count === 1 ? "story" : "stories"} with decision challenges this week.`,
      ar: `عدد القصص المكتملة التي تتضمن تحديات اتخاذ القرار هذا الأسبوع: ${count}.`,
    },
    domain,
    value: skill?.name ?? null,
    trend: count > lastWeek.length ? "rising" : count < lastWeek.length ? "falling" : "steady",
  };
}
