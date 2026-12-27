import { Navigate, useLoaderData, useLocation, useNavigate } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { ChildPinScreen } from "@/features/child/components/child-pin-screen";
import { listChildDetails, type ChildDetails } from "@/shared/api/children-api";
import { type FamilyPlan, getFamilyPlan, openChildren } from "@/shared/utils/family-plan";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { clearActiveChild, getSession, setActiveChild } from "@/shared/session/session-store";

// The child's PIN screen (FR-AUTH-002, FE-06, Figma "Child World · 6–8", section 1) on its own
// page. "Enter child interface" on the dashboard opens it, and so does the child's Log Out. The
// child comes in the history entry (`{ childId }`), not in the address; without one (an address
// typed or bookmarked) the parent's dashboard opens instead. There is no profile picker: tibyan v2
// has none.

type ChildPinData = { children: ApiResult<ChildDetails[]>; plan?: FamilyPlan } | null;

/** The history state that opens a child's PIN screen. */
export type ChildPinState = { childId?: string } | null;

/** Reads which child is about to enter. */
export async function loader(): Promise<ChildPinData> {
  const session = getSession();
  // Signed out: the area loader sends the visitor away.
  if (session.status !== "signed-in") return null;
  // Opening the PIN screen ends child mode, so nothing of the previous child stays in memory.
  clearActiveChild();
  const [children, plan] = await Promise.all([
    listChildDetails(session.token),
    getFamilyPlan(session.token),
  ]);
  return { children, ...(plan.ok ? { plan: plan.data } : {}) };
}

/** The PIN page before the child's pages. */
export function Component() {
  const data = useLoaderData<ChildPinData>();
  const { locale, dict } = useI18n();
  const navigate = useNavigate();
  const asked = (useLocation().state as ChildPinState)?.childId;
  const dashboard = `/${locale}/dashboard`;

  if (!data) return null;
  if (!data.children.ok) {
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
        <LoadFailed />
      </main>
    );
  }
  // A child the plan has no place for is locked: the dashboard opens instead
  const child = openChildren(data.children.data, data.plan).find((each) => each.id === asked);
  if (!child) return <Navigate to={dashboard} replace />;

  function open(chosen: ChildDetails) {
    setActiveChild({ id: chosen.id, displayName: chosen.name });
    void navigate(`/${locale}/today`);
  }

  return (
    <>
      <PageTitle title={dict.screens.childPin} />
      <ChildPinScreen child={child} onAccepted={() => open(child)} />
    </>
  );
}
