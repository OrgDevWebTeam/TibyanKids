import { useEffect } from "react";
import { Navigate, useLoaderData, useLocation, useNavigate } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { ChildPinScreen } from "@/features/child/components/child-pin-screen";
import { ParentGateScreen } from "@/features/child/components/parent-gate-screen";
import { listChildDetails, type ChildDetails } from "@/shared/api/children-api";
import { type FamilyPlan, getFamilyPlan, openChildren } from "@/shared/utils/family-plan";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import {
  clearActiveChild,
  getSession,
  handTo,
  setActiveChild,
} from "@/shared/session/session-store";

// The child's PIN screen (FR-AUTH-002, FE-06). The child comes in the history entry, not in the address.

type ChildPinData = {
  children: ApiResult<ChildDetails[]>;
  plan?: FamilyPlan;
  /** The child who already has the device: a typed address names no child. */
  handedTo?: string;
} | null;

/** The history state that opens a child's PIN screen. */
export type ChildPinState = { childId?: string } | null;

/** Reads which child is about to enter. */
export async function loader(): Promise<ChildPinData> {
  const session = getSession();
  // Signed out: the area loader sends the visitor away.
  if (session.status !== "signed-in") return null;
  const handedTo = session.activeChild?.id ?? session.handedTo;
  // Opening the PIN screen ends child mode, so nothing of the previous child stays in memory.
  clearActiveChild();
  const [children, plan] = await Promise.all([
    listChildDetails(session.token),
    getFamilyPlan(session.token),
  ]);
  return { children, handedTo, ...(plan.ok ? { plan: plan.data } : {}) };
}

/** The PIN page before the child's pages. */
export function Component() {
  const data = useLoaderData<ChildPinData>();
  const { locale, dict } = useI18n();
  const navigate = useNavigate();
  const asked = (useLocation().state as ChildPinState)?.childId;
  // A child the plan has no place for is locked, so they have no PIN screen
  const kids = data?.children.ok ? openChildren(data.children.data, data.plan) : [];
  const child =
    kids.find((each) => each.id === asked) ?? kids.find((each) => each.id === data?.handedTo);
  const childId = child?.id;

  // From here on the parent's pages open only through the parent gate
  useEffect(() => {
    if (childId) handTo(childId);
  }, [childId]);

  if (!data) return null;
  if (!data.children.ok) {
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
        <LoadFailed />
      </main>
    );
  }
  if (!child) {
    // The dashboard, but not past the gate for a child who was locked or removed meanwhile
    return data.handedTo ? (
      <ParentGateScreen childId={data.handedTo} />
    ) : (
      <Navigate to={`/${locale}/dashboard`} replace />
    );
  }

  function open(chosen: ChildDetails) {
    setActiveChild({ id: chosen.id, displayName: chosen.name });
    // In place of the PIN screen: Back never asks for the PIN again (2026-12-30)
    void navigate(`/${locale}/today`, { replace: true });
  }

  return (
    <>
      <PageTitle title={dict.screens.childPin} />
      <ChildPinScreen child={child} onAccepted={() => open(child)} />
    </>
  );
}
