import { type ApiResult, apiRequest } from "@/shared/api/client";

// The child's day (BE-04, FE-02): GET /api/v1/children/:id/today. Each item says which fixed rule
// chose it (`reasonRule`), so a parent can always see why it is in the day. 403 until the parent's
// consent is recorded. Only the fields the screens use.

/**
 * The planner's rules (apps/api/src/features/tasks/services/planDay.js), in the order it applies them.
 * "next_arabic" is in plans made before rules version 4 only.
 */
export type PlanRule =
  "resume_lesson" | "review_errors" | "continue_quran" | "arabic_day" | "next_arabic";

/** The Arabic planet's level (its day: three letters, five words or five sentences). */
export type ArabicDayLevel = "letters" | "words" | "sentences";

/** Today's portion of the Arabic planet: its level and how many items it brings. */
export type ArabicDayItem = {
  kind: "arabic";
  reasonRule: PlanRule;
  level: ArabicDayLevel;
  count: number;
};

/** An ayah to recite: its text is the reference text the API serves (FR-QUR-009). */
export type AyahItem = {
  kind: "ayah";
  reasonRule: PlanRule;
  surah: number;
  ayah: number;
  /** Null when the ayah is no longer in the reference data. */
  text: string | null;
};

/** A lesson, story or activity. Its fields are null when the content was removed. */
export type ContentItem = {
  kind: "content";
  reasonRule: PlanRule;
  contentId: string;
  title: string | null;
  type: "lesson" | "story" | "activity" | "quran_task" | "task" | null;
  domain: string | null;
  estimatedMinutes: number | null;
};

/** `done`: the child finished it today. */
export type PlanItem = (AyahItem | ContentItem | ArabicDayItem) & { done?: boolean };

export type DailyPlan = {
  /** YYYY-MM-DD, the family's day. */
  date: string;
  timeZone: string;
  items: PlanItem[];
};

/** The child's plan for today (GET /api/v1/children/:id/today). */
export async function getToday(token: string, childId: string): Promise<ApiResult<DailyPlan>> {
  const result = await apiRequest<{ plan: DailyPlan }>(
    `/api/v1/children/${encodeURIComponent(childId)}/today`,
    { token },
  );
  if (!result.ok) return result;
  const { date, timeZone, items } = result.data.plan;
  return { ok: true, data: { date, timeZone, items } };
}
