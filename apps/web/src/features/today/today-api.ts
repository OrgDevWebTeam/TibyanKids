import { type ApiResult, apiRequest } from "@/lib/api/client";

// The child's day (BE-04, FE-02): GET /api/v1/children/:id/today. Each item says which fixed rule
// chose it (`reasonRule`), so a parent can always see why it is in the day. 403 until the parent's
// consent is recorded. Only the fields the screens use.

/** The planner's rules (apps/api/src/planner/planDay.js), in the order it applies them. */
export type PlanRule = "resume_lesson" | "review_errors" | "continue_quran" | "next_arabic";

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

/** `done` is missing until the API has it. */
export type PlanItem = (AyahItem | ContentItem) & { done?: boolean };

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
