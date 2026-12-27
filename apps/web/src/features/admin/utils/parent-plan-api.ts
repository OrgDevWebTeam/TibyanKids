import { apiRequest } from "@/shared/api/client";
import type { AccountRow, AccountType, Cycle, PlanText } from "./subscriptions";
import type { PlanKey, Picked, PlanChoice } from "./plan-types";

/** One parent's plan now. `seen` goes back with a change, so nobody else's change is overwritten. */
export type ParentPlan = {
  type: AccountType;
  state: AccountRow["state"];
  plan: {
    key: PlanKey;
    name?: PlanText;
    cycle: Cycle;
    children: number;
    sessions: number;
    /** What an old custom plan had. */
    trackList: ("quran" | "arabic" | "faith" | "stories")[];
    picked?: Picked | null;
  } | null;
  periodEnd: string | null;
  /** False: a plan needs free months, because no time is open now. */
  openTime: boolean;
  canCancel: boolean;
  seen: string;
};

export type PlanPreview = {
  periodEnd: string;
  /** null: the plan ends on `periodEnd` and nothing is paid. */
  nextPaymentAt: string | null;
  nextPaymentCents: number | null;
};

/** The address of one family's plan. */
const parentPath = (id: string) => "/api/v1/admin/subscriptions/" + id;

/** Reads a family's plan. */
export const getParentPlan = (token: string, id: string) =>
  apiRequest<ParentPlan>(parentPath(id), { token });

/** Asks what a change of the plan would do. */
export const previewParentPlan = (
  token: string,
  id: string,
  body: { plan: PlanChoice; months: number; seen: string },
) => apiRequest<PlanPreview>(parentPath(id) + "/preview", { token, method: "POST", body });
