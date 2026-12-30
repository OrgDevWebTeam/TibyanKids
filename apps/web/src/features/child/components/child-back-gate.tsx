import { useCallback } from "react";
import { type Location, useBlocker, useNavigate } from "react-router";
import { ParentGateDialog } from "@/features/child/components/parent-gate-dialog";
import { childPage } from "@/shared/utils/child-address";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession, takeBack, useSession } from "@/shared/session/session-store";

// Back in child mode (2026-12-30): the browser's Back, out of the child's pages, asks for the
// parent's password first, as Return to Dashboard does. With it the parent's dashboard opens; without
// it the child stays where they were. Back between the child's own pages, and to their PIN page,
// works as usual.

/** The child area's pages (app/router.tsx), by the first part of the address after the language. */
const CHILD_PAGES = new Set([
  "child-pin",
  "today",
  "placement",
  "pet",
  "faith",
  "manners",
  "story",
  "quran",
  "arabic",
  "lesson",
  "streak",
  "learning-complete",
]);

/** Whether an address is one of the child's own pages: "/en/faith/..." is. */
export function isChildPage(pathname: string): boolean {
  const [, , page = ""] = pathname.split("/");
  return CHILD_PAGES.has(page);
}

/** Whether Back would take a child in child mode out of their pages. */
export function leavesChildMode(next: Location, historyAction: string): boolean {
  const session = getSession();
  return (
    historyAction === "POP" &&
    session.status === "signed-in" &&
    Boolean(session.activeChild) &&
    !isChildPage(next.pathname)
  );
}

export function ChildBackGate() {
  const { locale } = useI18n();
  const navigate = useNavigate();
  const session = useSession();
  const child = session.status === "signed-in" ? session.activeChild : undefined;
  const blocker = useBlocker(
    useCallback(
      ({ nextLocation, historyAction }: { nextLocation: Location; historyAction: string }) =>
        leavesChildMode(nextLocation, historyAction),
      [],
    ),
  );

  if (blocker.state !== "blocked" || !child) return null;
  // The child pages are always dark, and so is this box, as Return to Dashboard is there
  return (
    <div data-theme="dark" className="contents">
      <ParentGateDialog
        childId={child.id}
        onClose={() => blocker.reset?.()}
        onPassed={() => {
          // The device is the parent's again first, so the way to the dashboard is not stopped again
          blocker.reset?.();
          takeBack();
          void navigate(childPage(locale, "", child.id), { replace: true });
        }}
      />
    </div>
  );
}
