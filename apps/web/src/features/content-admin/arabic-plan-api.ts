import { type ApiResult, apiRequest } from "@/lib/api/client";

// The Arabic plan of each level (docs/contracts/arabic-plan.md): GET, PUT and DELETE
// /api/v1/content/arabic-plans. Content admins and platform admins only. A plan is a list of days,
// each the items the child learns that day. A level without a plan learns every item of its stage
// (beginner letters, intermediate words, advanced sentences), 3 letters or 5 words or sentences a day.

export const ARABIC_PLAN_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type ArabicPlanLevel = (typeof ARABIC_PLAN_LEVELS)[number];
export type ArabicPlanStage = "letters" | "words" | "sentences";

/** Fewest items in a plan: a day's question offers three letters, or three words for a gap. */
export const MIN_PLAN_ITEMS = 3;

/** The most items in one day, as the API allows. */
export const MAX_DAY_ITEMS = 10;

/** The items of a day when the level has no plan. */
export const PER_DAY: Record<ArabicPlanStage, number> = { letters: 3, words: 5, sentences: 5 };

/** One item to choose: the letter, word or sentence, and its name, meaning or English. */
export type ArabicOption = {
  code: string;
  text: string;
  meaning: { ar: string | null; en: string };
};

export type ArabicPlan = {
  level: ArabicPlanLevel;
  stage: ArabicPlanStage;
  /** Each day's codes, in the order the child learns them; null when the level has no plan. */
  days: string[][] | null;
  updatedAt: string | null;
  /** Every item of the stage, in the app's order (the list only). */
  options?: ArabicOption[];
};

const PLANS = "/api/v1/content/arabic-plans";

export function listArabicPlans(token: string): Promise<ApiResult<{ plans: ArabicPlan[] }>> {
  return apiRequest(PLANS, { token });
}

export function saveArabicPlan(
  token: string,
  level: ArabicPlanLevel,
  days: string[][],
): Promise<ApiResult<{ plan: ArabicPlan }>> {
  return apiRequest(`${PLANS}/${level}`, { method: "PUT", token, body: { days } });
}

export function clearArabicPlan(
  token: string,
  level: ArabicPlanLevel,
): Promise<ApiResult<{ plan: ArabicPlan }>> {
  return apiRequest(`${PLANS}/${level}`, { method: "DELETE", token });
}

/** The days a level teaches: its plan's, or every item cut into days as the API does. */
export function daysOf(plan: ArabicPlan): string[][] {
  if (plan.days) return plan.days;
  const codes = (plan.options ?? []).map((option) => option.code);
  const days: string[][] = [];
  for (let start = 0; start < codes.length; start += PER_DAY[plan.stage]) {
    days.push(codes.slice(start, start + PER_DAY[plan.stage]));
  }
  return days;
}

/** The same days with the items in this new order: each day keeps how many items it has. */
export function regrouped(days: readonly string[][], order: readonly string[]): string[][] {
  let start = 0;
  return days.map((day) => {
    const next = order.slice(start, start + day.length);
    start += day.length;
    return next;
  });
}

/** The list after moving the entry at `index` one place (-1 up, 1 down); unchanged at an end. */
export function moved<T>(items: readonly T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (to < 0 || to >= items.length) return [...items];
  const next = [...items];
  [next[index], next[to]] = [next[to]!, next[index]!];
  return next;
}
