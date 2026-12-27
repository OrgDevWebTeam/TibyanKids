import { type Plan, type PlanChoice } from "@/shared/api/subscription-api";
import { choiceOf, planFromSearch, planToSearch } from "@/shared/utils/plans";

// What is picked for a custom plan, kept in this tab, so it is still there in the other language,
// after a refresh and on the way back from the checkout.

const KEY = "tibyan.custom-plan.v1";

/** Whose picks they are, and the plan they started from: after a purchase they are old. */
const ownerOf = (userId: string, plan: Plan | undefined) =>
  `${userId}?${plan ? planToSearch(choiceOf(plan)) : ""}`;

/** Keeps the custom plan until the family comes back. */
export function keepDraft(userId: string, plan: Plan | undefined, draft: PlanChoice) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify([ownerOf(userId, plan), planToSearch(draft)]));
  } catch {
    // Storage is blocked: the picks last as long as the page
  }
}

/** The custom plan that was kept. */
export function keptDraft(userId: string, plan: Plan | undefined): PlanChoice | undefined {
  try {
    const [owner, draft] = JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as string[];
    if (owner !== ownerOf(userId, plan)) return undefined;
    const kept = planFromSearch(new URLSearchParams(draft));
    return kept?.planets && kept;
  } catch {
    return undefined;
  }
}
