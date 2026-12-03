import { useNavigate } from "react-router";
import { CloseIcon } from "@/features/dashboard/dashboard-icons";
import { useI18n } from "@/i18n/locale-data";
import { clearActiveChild, useSession } from "@/lib/session/session-store";

const GLASS =
  "border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.08)] backdrop-blur-md text-[#f3f0ff]";
const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * The top bar of the Child World screens (Figma "Child World · 6–8", Space home): the child's
 * avatar and name in a glass pill at the start, and the way out (X05) at the end, which returns
 * to the profile picker. The level, XP and bell of the design come with their APIs.
 */
export function ChildWorldBar() {
  const { dict, locale } = useI18n();
  const session = useSession();
  const navigate = useNavigate();
  const child = session.status === "signed-in" ? session.activeChild : undefined;

  function exit() {
    clearActiveChild();
    void navigate(`/${locale}/profiles`);
  }

  return (
    <header className="flex items-center justify-between gap-4 px-4 py-4 sm:px-8">
      {child ? (
        <span className={`inline-flex h-12 items-center gap-2 rounded-full p-1 pe-4 ${GLASS}`}>
          <span
            aria-hidden="true"
            className="grid size-10 place-items-center rounded-full bg-[#2a1f5c] font-extrabold"
          >
            {child.displayName.trim().charAt(0)}
          </span>
          <bdi className="font-bold">{child.displayName}</bdi>
        </span>
      ) : (
        <span />
      )}
      <button
        type="button"
        onClick={exit}
        aria-label={dict.childMode.exit}
        className={`grid size-12 place-items-center rounded-full ${GLASS} ${FOCUS_RING}`}
      >
        <CloseIcon className="size-6" />
      </button>
    </header>
  );
}
