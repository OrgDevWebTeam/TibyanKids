// The Quran and Arabic levels a child learns at. The placement test sets them, on a plan that has it
// (`placementTest`, src/features/billing/services/planLimits.js). On a plan without the test, such as the free one, a
// child who was never tested starts both planets as a beginner. Nothing is saved, so the test still
// comes first once the family has a plan with it.
import { limitsOfFamily } from "../../billing/services/planLimits.js";

/** `{ quranLevel, arabicLevel }`, 0 to 5; null: the placement test comes first. */
export async function tracksOf(child) {
  const { quranLevel = null, arabicLevel = null } = child;
  if (quranLevel !== null && arabicLevel !== null) return { quranLevel, arabicLevel };
  const { placementTest } = await limitsOfFamily(child.familyId);
  if (placementTest) return { quranLevel, arabicLevel };
  return { quranLevel: quranLevel ?? 0, arabicLevel: arabicLevel ?? 0 };
}
