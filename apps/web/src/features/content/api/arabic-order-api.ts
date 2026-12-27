import { type ApiResult, apiRequest } from "@/shared/api/client";

// The Arabic planet's levels (docs/contracts/arabic-order.md): GET /api/v1/content/arabic-levels and
// PUT .../:level/order. Content admins and platform admins only. A level teaches every item of its
// stage (beginner letters, intermediate words, advanced sentences) in this order, 3 letters or 5 words
// or sentences a day.

/** A letter, word or sentence, and its name, meaning or English. */
export type ArabicTaught = {
  code: string;
  text: string;
  meaning: { ar: string | null; en: string };
};

export type ArabicLevel = {
  level: "beginner" | "intermediate" | "advanced";
  stage: "letters" | "words" | "sentences";
  /** In the order children learn them. */
  items: ArabicTaught[];
};

const LEVELS = "/api/v1/content/arabic-levels";

/** Reads the order of the Arabic lessons. */
export function listArabicLevels(token: string): Promise<ApiResult<{ levels: ArabicLevel[] }>> {
  return apiRequest(LEVELS, { token });
}

/** Every item of the level, in its new order. */
export function saveArabicOrder(
  token: string,
  level: ArabicLevel["level"],
  items: string[],
): Promise<ApiResult<{ level: ArabicLevel }>> {
  return apiRequest(`${LEVELS}/${level}/order`, { method: "PUT", token, body: { items } });
}
