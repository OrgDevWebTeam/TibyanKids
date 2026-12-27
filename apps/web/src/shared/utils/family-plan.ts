import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router";
import { type ApiResult, apiRequest } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { type PlanText } from "@/shared/api/subscription-api";

// What the family's plan allows now (GET /api/v1/families/me/plan, docs/contracts/admin-plans.md).
// The pages offer the plans where there is nothing left. The API keeps every limit itself, so a page
// without an answer shows its usual buttons.

export type FamilyPlan = {
  plan: { key: string; name: PlanText };
  /** null: no limit. */
  limits: {
    children: number | null;
    oneToOne: number | null;
    groupSessions: number | null;
    levelUp: boolean;
    teacherReview: boolean;
    placementTest: boolean;
  };
  canAddChild: boolean;
  /** The children another one-to-one session can be booked for. */
  canBookFor: string[];
  /** The children the plan has no place for, the ones added last. Missing from an older API. */
  lockedChildren?: string[];
};

/** Reads the family's plan. */
export const getFamilyPlan = (token: string): Promise<ApiResult<FamilyPlan>> =>
  apiRequest<FamilyPlan>("/api/v1/families/me/plan", { token });

/** The children the family can open: the ones its plan has a place for. */
export const openChildren = <T extends { id: string }>(
  kids: T[],
  plan: FamilyPlan | undefined,
): T[] => kids.filter((kid) => !plan?.lockedChildren?.includes(kid.id));

/** Whether the family has the free plan. */
export const isFree = (plan: FamilyPlan | undefined) => plan?.plan.key === "free";

/** Whether a one-to-one session can be booked for one of these children. */
export const canBook = (plan: FamilyPlan | undefined, childIds: string[]) =>
  !plan ||
  (childIds.length > 0
    ? childIds.some((id) => plan.canBookFor.includes(id))
    : plan.limits.oneToOne !== 0);

// An admin can change a plan while the page is open
const CHECK_MS = 60_000;

/** The plan, read again on every page, back on the tab, and every minute on screen. */
export function useFamilyPlan(first: FamilyPlan | undefined): FamilyPlan | undefined {
  const [plan, setPlan] = useState(first);
  const { pathname } = useLocation();

  const check = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in" || document.visibilityState === "hidden") return;
    const answer = await getFamilyPlan(session.token);
    if (!answer.ok) return;
    // The same answer keeps the same object, so nothing is drawn or loaded again for it
    setPlan((now) => (JSON.stringify(now) === JSON.stringify(answer.data) ? now : answer.data));
  }, []);

  // The loader read it again, as after a child was added
  useEffect(() => {
    if (first) setPlan(first);
  }, [first]);
  useEffect(() => void check(), [check, pathname]);
  useEffect(() => {
    const again = () => void check();
    const timer = window.setInterval(again, CHECK_MS);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, [check]);
  return plan;
}
