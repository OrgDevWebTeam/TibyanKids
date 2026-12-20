import { type ApiResult, apiRequest } from "@/lib/api/client";

// The Arabic plan of each level (docs/contracts/arabic-plan.md): GET, PUT and DELETE
// /api/v1/content/arabic-plans. Content admins and platform admins only. A level without a plan
// learns every item of its stage: beginner letters, intermediate words, advanced sentences.

export const ARABIC_PLAN_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type ArabicPlanLevel = (typeof ARABIC_PLAN_LEVELS)[number];
export type ArabicPlanStage = "letters" | "words" | "sentences";

/** Fewest items in a plan: a day's question offers three letters, or three words for a gap. */
export const MIN_PLAN_ITEMS = 3;

/** One item to choose: the letter, word or sentence, and its name, meaning or English. */
export type ArabicOption = {
  code: string;
  text: string;
  meaning: { ar: string | null; en: string };
};

export type ArabicPlan = {
  level: ArabicPlanLevel;
  stage: ArabicPlanStage;
  /** The codes in the order the child learns them; null when the level has no plan. */
  items: string[] | null;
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
  items: string[],
): Promise<ApiResult<{ plan: ArabicPlan }>> {
  return apiRequest(`${PLANS}/${level}`, { method: "PUT", token, body: { items } });
}

export function clearArabicPlan(
  token: string,
  level: ArabicPlanLevel,
): Promise<ApiResult<{ plan: ArabicPlan }>> {
  return apiRequest(`${PLANS}/${level}`, { method: "DELETE", token });
}

/** The list after moving the item at `index` one place (-1 up, 1 down); unchanged at an end. */
export function moved(items: readonly string[], index: number, by: -1 | 1): string[] {
  const to = index + by;
  if (to < 0 || to >= items.length) return [...items];
  const next = [...items];
  [next[index], next[to]] = [next[to]!, next[index]!];
  return next;
}
