import type { ChildDetails } from "@/shared/api/children-api";
import type { RefObject, Dispatch, SetStateAction, ReactNode } from "react";
import { Button } from "@tibyan/ui";
import { CloseIcon, LockIcon, LogOutIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ActiveChild } from "@/shared/session/session-store";

/** The text with the child's name in its `{name}` slot; bdi keeps the name's own direction. */
function withName(text: string, name: string): ReactNode {
  const [before, after] = text.split("{name}");
  return (
    <>
      {before}
      <bdi>{name}</bdi>
      {after}
    </>
  );
}

type ChildChipProps = {
  chip: RefObject<HTMLButtonElement | null>;
  child: ActiveChild;
  open: boolean;
  menuId: string;
  setOpen: Dispatch<SetStateAction<boolean>>;
  picture: string | undefined;
  level: "beginner" | "intermediate" | "advanced" | null | undefined;
  details:
    | Pick<ChildDetails, "id" | "status" | "ageBand" | "level" | "hasPhoto" | "avatarId" | "pet">
    | undefined;
};

/** The child's picture, name and level. */
export function ChildChip({
  chip,
  child,
  open,
  menuId,
  setOpen,
  picture,
  level,
  details,
}: ChildChipProps) {
  const { dict } = useI18n();
  const t = dict.childMode;
  return (
    <button
      ref={chip}
      type="button"
      aria-label={t.menu.replace("{name}", child.displayName)}
      aria-expanded={open}
      aria-controls={menuId}
      onClick={() => setOpen((value) => !value)}
      className={`grid min-h-11 place-items-center rounded-full ${FOCUS_RING}`}
    >
      <span
        className={`inline-flex h-10 items-center gap-2 rounded-full ps-2 pe-3.5 backdrop-blur-[17.5px] tablet:h-12 tablet:gap-[9px] tablet:ps-[5px] tablet:pe-4 desktop:h-14 desktop:gap-2.5 desktop:ps-1.5 desktop:pe-[18px] ${GLASS}`}
      >
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-[#2a1f5c] font-extrabold tablet:size-[38px] desktop:size-11"
        >
          {picture ? (
            <img src={picture} alt="" className="size-full object-cover" />
          ) : (
            child.displayName.trim().charAt(0)
          )}
        </span>
        <span className="flex flex-col items-start">
          <bdi className="text-[15px] leading-5 font-bold tablet:text-lg tablet:leading-6">
            {child.displayName}
          </bdi>
          {(level || details) && (
            <span className="text-[13px] leading-[18px] font-bold text-[#a99bdb] tablet:text-sm tablet:leading-5">
              {level ? dict.spaceHome.levelNames[level] : dict.teacher.students.unassigned}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

type MenuPanelProps = {
  menu: RefObject<HTMLDivElement | null>;
  menuId: string;
  open: boolean;
  hasParent: boolean;
  openGate: () => void;
  ask: () => void;
};

/** What the menu offers. */
export function MenuPanel({ menu, menuId, open, hasParent, openGate, ask }: MenuPanelProps) {
  const { dict } = useI18n();
  const t = dict.childMode;
  return (
    <div
      ref={menu}
      id={menuId}
      hidden={!open}
      className={`absolute start-0 top-full mt-2 w-[262px] rounded-[20px] p-2 backdrop-blur-md motion-safe:animate-fade-in tablet:w-[300px] ${GLASS}`}
    >
      {hasParent && (
        <>
          <button
            type="button"
            onClick={openGate}
            className={`flex h-13 w-full items-center gap-3 rounded-[14px] bg-[rgb(139_124_246/0.2)] px-3 text-start hover:bg-[rgb(139_124_246/0.3)] tablet:h-16 ${FOCUS_RING}`}
          >
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-full bg-[#8b7cf6] text-[#1a1238] tablet:size-10"
            >
              <LockIcon className="size-5" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-[15px] leading-5 font-bold">{dict.parentGate.title}</span>
              <span className="text-caption leading-[18px] font-medium whitespace-nowrap text-[#a99bdb]">
                {dict.parentGate.menuHint}
              </span>
            </span>
          </button>
          <div aria-hidden="true" className="my-1 h-px bg-[rgb(255_255_255/0.16)]" />
        </>
      )}
      <button
        type="button"
        onClick={ask}
        className={`flex h-13 w-full items-center gap-3 rounded-[14px] bg-[rgb(255_153_128/0.14)] px-3 leading-6 font-bold hover:bg-[rgb(255_153_128/0.24)] tablet:h-16 ${FOCUS_RING}`}
      >
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-full bg-[#ff987d] text-[#1a1238] tablet:size-10"
        >
          <LogOutIcon className="size-5 rtl:-scale-x-100" />
        </span>
        {t.logOut}
      </button>
    </div>
  );
}

type LogOutDialogProps = {
  dialog: RefObject<HTMLDialogElement | null>;
  titleId: string;
  bodyId: string;
  leaving: boolean;
  title: RefObject<HTMLHeadingElement | null>;
  child: ActiveChild;
  logOut: () => void;
};

/** Asks before the child logs out. */
export function LogOutDialog({
  dialog,
  titleId,
  bodyId,
  leaving,
  title,
  child,
  logOut,
}: LogOutDialogProps) {
  const { dict } = useI18n();
  const t = dict.childMode;
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      // The goodbye goes on by itself, so Escape does not close it.
      onCancel={(event) => leaving && event.preventDefault()}
      className="m-auto w-[min(30rem,calc(100%-2rem))] rounded-dialog border-0 bg-surface p-0 text-ink shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_4px_12px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] backdrop:bg-[rgb(5_3_19/0.8)] motion-safe:open:animate-dialog-in motion-reduce:open:animate-fade-in"
    >
      <div className="flex flex-col gap-4 p-6">
        <div className="flex items-center justify-between">
          <span
            aria-hidden="true"
            className="grid size-16 place-items-center rounded-full bg-[#2a1f5c]"
          >
            <LogOutIcon className="size-8 rtl:-scale-x-100" />
          </span>
          {!leaving && (
            <button
              type="button"
              aria-label={t.close}
              onClick={() => dialog.current?.close()}
              className={`grid size-14 place-items-center rounded-full text-[#c1baff] hover:bg-[#2a1f5c] ${FOCUS_RING}`}
            >
              <CloseIcon className="size-6" />
            </button>
          )}
        </div>
        <div className={`flex flex-col ${leaving ? "gap-4" : "gap-2"}`}>
          <h2
            id={titleId}
            ref={title}
            tabIndex={-1}
            className={`text-2xl leading-8 font-bold focus:outline-none rtl:leading-9 ${
              leaving ? "ltr:leading-11" : ""
            }`}
          >
            {leaving ? withName(t.goodbyeTitle, child.displayName) : t.logOutTitle}
          </h2>
          <p id={bodyId} className="leading-6 font-medium text-ink-muted rtl:leading-7">
            {leaving ? t.goodbyeBody : withName(t.logOutBody, child.displayName)}
          </p>
        </div>
        {!leaving && (
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="ghost" onClick={() => dialog.current?.close()}>
              {t.stay}
            </Button>
            <Button onClick={logOut}>{t.logOut}</Button>
          </div>
        )}
      </div>
    </dialog>
  );
}

// Glass/Child: world/glass/fill (white at 3%) with a 1px world/glass/border (16%), the same in
// every flow's nav bar.
export const GLASS =
  "border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] text-[#f3f0ff]";

export const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";
