// The Quran and Arabic levels. On a plan without the test the child starts as a beginner, and nothing is saved.
import { limitsOfFamily } from "../../billing/services/planLimits.js";

/** `{ quranLevel, arabicLevel }`, 0 to 5; null: the placement test comes first. */
export async function tracksOf(child) {
  const { quranLevel = null, arabicLevel = null } = child;
  if (quranLevel !== null && arabicLevel !== null) return { quranLevel, arabicLevel };
  const { placementTest } = await limitsOfFamily(child.familyId);
  if (placementTest) return { quranLevel, arabicLevel };
  return { quranLevel: quranLevel ?? 0, arabicLevel: arabicLevel ?? 0 };
}
