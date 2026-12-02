// The child's day (BE-04): GET /children/:id/today
import AppError from "../utils/AppError.js";
import ConsentRecord from "../Models/ConsentRecord.js";
import Content from "../Models/Content.js";
import { findMyChild } from "../utils/findMyChild.js";
import { findAyah } from "../quran/referenceAyat.js";
import { planFor } from "../planner/dailyPlans.js";

/** Each item with what the app shows: the ayah text, or the content's title and type. */
async function showItems(items) {
  const ids = items.filter((item) => item.kind === "content").map((item) => item.contentId);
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
        reasonRule: item.reasonRule,
        surah: item.surah,
        ayah: item.ayah,
        text: ayah?.text ?? null,
      };
    }
    const content = contents.get(String(item.contentId));
    return {
      kind: "content",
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
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  // No plan, and nothing about the child is read, without the parent's consent
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id))) {
    throw new AppError(403, "Active consent is required");
  }

  const plan = await planFor(child);
  res.status(200).json({
    status: "success",
    plan: {
      date: plan.date,
      timeZone: plan.timeZone,
      rulesVersion: plan.rulesVersion,
      items: await showItems(plan.items),
    },
  });
}
