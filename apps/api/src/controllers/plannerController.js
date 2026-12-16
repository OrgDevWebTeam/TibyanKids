// The child's day (BE-04): GET /children/:id/today

import Progress from "../Models/Progress.js";
import QuranAttempt from "../Models/QuranAttempt.js";
import { decisionOf } from "../learner/learnerProfile.js";
import { addDays, startOfDay } from "../summaries/days.js";
import Content from "../Models/Content.js";
import { activeChild } from "../utils/findMyChild.js";
import { findAyah } from "../quran/referenceAyat.js";
import { planFor } from "../planner/dailyPlans.js";

/** Each item with what the app shows: the ayah text, or the content's title and type. */
async function showItems({ items, childId, familyId, date, timeZone }) {
  const today = { $gte: startOfDay(date, timeZone), $lt: startOfDay(addDays(date, 1), timeZone) };
  const ids = items.filter((item) => item.kind === "content").map((item) => item.contentId);
  const [completed, attempts] = await Promise.all([
    Progress.distinct("contentId", {
      childId,
      familyId,
      contentId: { $in: ids },
      status: "completed",
      completedAt: today,
    }),
    QuranAttempt.find({ childId, familyId, createdAt: today })
      .select("surah ayah result.decision teacherDecision")
      .lean(),
  ]);
  const finished = new Set(completed.map(String));
  const contents = new Map(
    (
      await Content.find({ _id: { $in: ids } })
        .select("title type domain estimatedMinutes")
        .lean()
    ).map((content) => [String(content._id), content]),
  );

  return items.map((item) => {
    if (item.kind === "ayah") {
      const ayah = findAyah(item.surah, item.ayah);
      return {
        kind: "ayah",
        done: attempts.some(
          (a) => a.surah === item.surah && a.ayah === item.ayah && decisionOf(a) === "accepted",
        ),
        reasonRule: item.reasonRule,
        surah: item.surah,
        ayah: item.ayah,
        text: ayah?.text ?? null,
      };
    }
    const content = contents.get(String(item.contentId));
    return {
      kind: "content",
      done: finished.has(String(item.contentId)),
      reasonRule: item.reasonRule,
      contentId: item.contentId,
      title: content?.title ?? null,
      type: content?.type ?? null,
      domain: content?.domain ?? null,
      estimatedMinutes: content?.estimatedMinutes ?? null,
    };
  });
}

export async function getToday(req, res) {
  const child = await activeChild(req);

  const plan = await planFor(child);
  res.status(200).json({
    status: "success",
    plan: {
      date: plan.date,
      timeZone: plan.timeZone,
      rulesVersion: plan.rulesVersion,
      items: await showItems(plan),
    },
  });
}
