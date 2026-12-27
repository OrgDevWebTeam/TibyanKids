// The child's day (BE-04): GET /children/:id/today

import Progress from "../../progress/models/Progress.js";
import QuranAttempt from "../../quran/models/QuranAttempt.js";
import { decisionOf } from "../../progress/services/learnerProfile.js";
import { addDays, startOfDay } from "../../../shared/days.js";
import Content from "../../content/models/Content.js";
import { activeChild } from "../../../shared/security/findMyChild.js";
import { findAyah } from "../../quran/services/referenceAyat.js";
import { planFor } from "../services/dailyPlans.js";
import { arabicItemsToday } from "../../arabic/controllers/arabicTodayController.js";
import { arabicStage } from "../../progress/services/arabicStage.js";

/**
 * Each item with what the app shows: the ayah text, the content's title and type, or the Arabic
 * planet's level and how many items its day brings. An Arabic day is done when each of today's
 * items is finished.
 */
async function showItems(child, { items, childId, familyId, date, timeZone }) {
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
  const arabic = items.find((item) => item.kind === "arabic");
  let arabicLevel = arabic?.level;
  let arabicItems = arabic ? await arabicItemsToday(child, arabicLevel) : [];
  // The level can change after the day's plan was made (a teacher sets it): a day not done yet
  // shows what the planet gives now
  if (arabic && !arabicItems.every(({ finished: done }) => done)) {
    const now = await arabicStage(child);
    if (now && now !== arabicLevel) {
      arabicLevel = now;
      arabicItems = await arabicItemsToday(child, now);
    }
  }
  const contents = new Map(
    (
      await Content.find({ _id: { $in: ids } })
        .select("title type domain estimatedMinutes")
        .lean()
    ).map((content) => [String(content._id), content]),
  );

  return items.map((item) => {
    if (item.kind === "arabic") {
      return {
        kind: "arabic",
        done: arabicItems.every((arabicItem) => arabicItem.finished),
        reasonRule: item.reasonRule,
        level: arabicLevel,
        count: arabicItems.length,
      };
    }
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
      items: await showItems(child, plan),
    },
  });
}
