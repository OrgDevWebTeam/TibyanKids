import { type ArabicDayLevel, type DailyPlan, type PlanRule } from "@/features/child/api/today-api";

/** What a row needs from the 25 ayat of the prototype (GET /quran/ayat): the surah's names. */
type SurahNames = { surah: number; surahNameAr: string; surahNameEn: string };

// The rows of "Today's missions" (FE-02, Figma "Child World · 6–8", section 12: Missions · Today's
// missions side sheet). Each item of the day's plan (BE-04) is one mission. Pure, so it is easy to
// test.

export type PlanRow = {
  /** Finished today; missing when the API does not say. */
  done?: boolean;
} & (
  | {
      kind: "ayah";
      key: string;
      rule: PlanRule;
      surah: number;
      ayah: number;
      /** The surah's name in both languages, from the 25 ayat of the prototype. */
      surahName?: { ar: string; en: string };
    }
  | {
      kind: "arabic";
      key: string;
      rule: PlanRule;
      level: ArabicDayLevel;
      count: number;
    }
  | {
      kind: "content";
      key: string;
      rule: PlanRule;
      contentId: string;
      title: string;
      type: "lesson" | "story" | "activity" | "quran_task" | "task" | null;
      /** The growth domain, as the API names it: the Space home puts the mission on its planet. */
      domain?: string;
      minutes?: number;
    }
);

/** The plan's items as rows, in the plan's order. Removed content (no title) is left out. */
export function planRows(plan: DailyPlan, ayat: SurahNames[]): PlanRow[] {
  const rows: PlanRow[] = [];
  for (const item of plan.items) {
    if (item.kind === "ayah") {
      const found = ayat.find((a) => a.surah === item.surah);
      rows.push({
        kind: "ayah",
        key: `${item.reasonRule}:${item.surah}:${item.ayah}`,
        rule: item.reasonRule,
        surah: item.surah,
        ayah: item.ayah,
        ...(item.done !== undefined ? { done: item.done } : {}),
        ...(found ? { surahName: { ar: found.surahNameAr, en: found.surahNameEn } } : {}),
      });
    } else if (item.kind === "arabic") {
      rows.push({
        kind: "arabic",
        key: `${item.reasonRule}:${item.level}`,
        rule: item.reasonRule,
        level: item.level,
        count: item.count,
        ...(item.done !== undefined ? { done: item.done } : {}),
      });
    } else if (item.title) {
      rows.push({
        kind: "content",
        key: `${item.reasonRule}:${item.contentId}`,
        rule: item.reasonRule,
        contentId: item.contentId,
        title: item.title,
        type: item.type,
        ...(item.done !== undefined ? { done: item.done } : {}),
        ...(item.domain ? { domain: item.domain } : {}),
        ...(item.estimatedMinutes ? { minutes: item.estimatedMinutes } : {}),
      });
    }
  }
  return rows;
}
