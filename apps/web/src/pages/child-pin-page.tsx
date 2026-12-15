import { Navigate, useLoaderData, useLocation, useNavigate } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { ChildPinScreen } from "./child-pin-screen";
import { listChildren, type ChildProfile } from "@/features/children/children-api";
import { childPage } from "@/features/dashboard/child-address";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { clearActiveChild, getSession, setActiveChild } from "@/lib/session/session-store";

// The child's PIN screen (FR-AUTH-002, FE-06, Figma "Child World · 6–8", section 1) on its own
// page. "Enter child interface" on the dashboard opens it, and so does the child's Log Out. The
// child comes in the history entry (`{ childId }`), not in the address; without one (an address
// typed or bookmarked) the parent's dashboard opens instead. There is no profile picker: tibyan v2
// has none.

type ChildPinData = { children: ApiResult<ChildProfile[]> } | null;

/** The history state that opens a child's PIN screen. */
export type ChildPinState = { childId?: string } | null;

export async function loader(): Promise<ChildPinData> {
  const session = getSession();
  // Signed out: the area loader sends the visitor away.
  if (session.status !== "signed-in") return null;
  // Opening the PIN screen ends child mode, so nothing of the previous child stays in memory.
  clearActiveChild();
  return { children: await listChildren(session.token) };
}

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
  const child = data.children.data.find((each) => each.id === asked);
  if (!child) return <Navigate to={dashboard} replace />;

  function open(chosen: ChildProfile) {
    setActiveChild({ id: chosen.id, displayName: chosen.displayName });
    void navigate(`/${locale}/today`);
  }

  return (
    <>
      <PageTitle title={dict.screens.childPin} />
      <ChildPinScreen
        child={child}
        homePath={childPage(locale, "", child.id)}
        onAccepted={() => open(child)}
      />
    </>
  );
}
