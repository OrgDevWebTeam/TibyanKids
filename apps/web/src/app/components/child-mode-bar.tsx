import { Button } from "@tibyan/ui";
import { useNavigate } from "react-router";
import { useI18n } from "@/shared/i18n/locale-data";
import { clearActiveChild, useSession } from "@/shared/session/session-store";

/**
 * X05 — the way out of child mode, on every page of the child area. It opens the child's PIN
 * screen, as the child's Log Out does.
 */
export function ChildModeBar() {
  const { dict, locale } = useI18n();
  const session = useSession();
  const navigate = useNavigate();
  const child = session.status === "signed-in" ? session.activeChild : undefined;

  function handleExit() {
    clearActiveChild();
    void navigate(`/${locale}/child-pin`, { state: { childId: child?.id } });
  }

  return (
    <div className="border-b border-line bg-surface-muted">
      <div className="mx-auto flex w-full max-w-5xl items-center gap-4 px-4 py-2 sm:px-6">
        {child && (
          <p className="font-semibold">
            <bdi>{child.displayName}</bdi>
          </p>
        )}
        <Button variant="secondary" className="ms-auto" onClick={handleExit}>
          {dict.childMode.exit}
        </Button>
      </div>
    </div>
  );
}
