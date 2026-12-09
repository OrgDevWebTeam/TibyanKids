import { useNavigate } from "react-router";
import { CloseIcon } from "@/features/dashboard/dashboard-icons";
import { useI18n } from "@/i18n/locale-data";
import { clearActiveChild, useSession } from "@/lib/session/session-store";

// Glass/Child · Control: world/glass/fill (white at 3%) with a 1px world/glass/border (16%), the
// same in every flow's nav bar. Its frost is 35 in every nav bar (Ola, 09/12); CSS blur is half
// the Figma value, as for the other blurs of the Child World.
const GLASS =
  "border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] backdrop-blur-[17.5px] text-[#f3f0ff]";
const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * The top bar of the Child World screens (Figma "Child World · 6–8", Home nav bar and CW/Mobile
 * nav bar): the child's avatar and name in a glass pill at the start, and the way out (X05) at the
 * end, which returns to the profile picker. Controls are 40px (in 44px tap targets) on a phone,
 * 48 on a tablet and 56 on a desktop. The level, XP, bell and language switch of the design come
 * with their APIs.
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
    <header className="flex items-center justify-between gap-4 px-12 pt-3 pb-4 tablet:px-10 tablet:pt-[26px] desktop:px-16 desktop:pt-8">
      {child ? (
        <span
          className={`inline-flex h-10 items-center gap-2 rounded-full ps-2 pe-3.5 tablet:h-12 tablet:gap-[9px] tablet:ps-[5px] tablet:pe-4 desktop:h-14 desktop:gap-2.5 desktop:ps-1.5 desktop:pe-[18px] ${GLASS}`}
        >
          <span
            aria-hidden="true"
            className="grid size-8 place-items-center rounded-full bg-[#2a1f5c] font-extrabold tablet:size-[38px] tablet:rounded-2xl desktop:size-11"
          >
            {child.displayName.trim().charAt(0)}
          </span>
          <bdi className="text-[15px] leading-5 font-bold tablet:text-lg tablet:leading-6">
            {child.displayName}
          </bdi>
        </span>
      ) : (
        <span />
      )}
      <button
        type="button"
        onClick={exit}
        aria-label={dict.childMode.exit}
        className={`grid size-11 place-items-center rounded-full tablet:size-12 desktop:size-14 ${FOCUS_RING}`}
      >
        <span
          aria-hidden="true"
          className={`grid size-10 place-items-center rounded-full tablet:size-12 desktop:size-14 ${GLASS}`}
        >
          <CloseIcon className="size-5 tablet:size-6" />
        </span>
      </button>
    </header>
  );
}
