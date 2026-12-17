import { Button } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { childPicture } from "@/features/children/avatars";
import { useChildPhotos } from "@/features/children/child-photos";
import { CloseIcon, LockIcon, LogOutIcon } from "@/features/dashboard/dashboard-icons";
import { useI18n } from "@/i18n/locale-data";
import { type ActiveChild, clearActiveChild, getSession } from "@/lib/session/session-store";
import { type ChildSummary } from "./child-summary";
import { type ChildPinState } from "./child-pin-page";
import { ParentGateDialog } from "./parent-gate-dialog";

// Glass/Child: world/glass/fill (white at 3%) with a 1px world/glass/border (16%), the same in
// every flow's nav bar.
export const GLASS =
  "border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] text-[#f3f0ff]";
export const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** How long the goodbye shows before the child's PIN screen opens. */
const GOODBYE_MS = 2000;

/** "Level 3": in Arabic the design writes the number as a word, which the dictionary has up to 10. */
function levelText(level: number, words: Record<string, string>, other: string): string {
  return words[String(level)] ?? other.replace("{n}", String(level));
}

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

/**
 * The child's chip and the way out (X05), Figma "Child World · 6–8", section "9c· Space home ·
 * Journey map · live session notification + Log out": a tap on the avatar and name opens a menu
 * with Log Out, which asks first, says "See you soon" for two seconds and goes to the child's PIN
 * screen. The parent stays signed in, as the PIN is theirs to keep. Above it, "Return to Dashboard"
 * (Figma "Parent Dashboard", section 16) asks for the parent's password first. A child signed in
 * with a QR has no parent on this device, so no way to a dashboard. The level
 * under the name shows when the API gave it.
 */
export function ChildMenu({ child, summary }: { child: ActiveChild; summary: ChildSummary }) {
  const { dict, locale } = useI18n();
  const t = dict.childMode;
  const navigate = useNavigate();
  const { details, rewards } = summary;
  const photos = useChildPhotos(details ? [details] : []);
  const picture = childPicture(photos.urls.get(child.id), details?.avatarId);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [gate, setGate] = useState(false);
  const [hasParent] = useState(() => {
    const session = getSession();
    return session.status === "signed-in" && !session.childLogin;
  });
  const menuId = useId();
  const titleId = useId();
  const bodyId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // Escape or a tap outside closes the menu; Escape puts focus back on the chip. The arrow keys
  // move between the items.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step && wrapper.current?.contains(document.activeElement)) {
        event.preventDefault();
        const items = [...(menu.current?.querySelectorAll("button") ?? [])];
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        // From the chip, down opens on the first item and up on the last.
        const next = index < 0 ? (step > 0 ? 0 : items.length - 1) : index + step;
        items[(next + items.length) % items.length]?.focus();
        return;
      }
      if (event.key !== "Escape") return;
      setOpen(false);
      chip.current?.focus();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!leaving) return;
    title.current?.focus();
    const timer = window.setTimeout(() => {
      const state: ChildPinState = { childId: child.id };
      void navigate(`/${locale}/child-pin`, { replace: true, state });
    }, GOODBYE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, child.id, locale, navigate]);

  function openGate() {
    setOpen(false);
    // As in `ask`: the pop-up gives focus back to the chip.
    chip.current?.focus();
    setGate(true);
  }

  function ask() {
    setOpen(false);
    // The dialog gives focus back to where it was: the chip, not the menu that just closed.
    chip.current?.focus();
    dialog.current?.showModal();
  }

  function logOut() {
    // Child mode ends at once; the goodbye only shows over the page the child was on.
    clearActiveChild();
    setLeaving(true);
  }

  return (
    <div ref={wrapper} className="relative">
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
            {rewards && (
              <span className="text-[13px] leading-[18px] font-bold text-[#a99bdb] tablet:text-sm tablet:leading-5">
                {levelText(rewards.level, t.levels, t.level)}
              </span>
            )}
          </span>
        </span>
      </button>

      {/* CW/Profile menu · Parent gate: 300px with 64px items, and 262 with 52 on a phone, 8px
          under the chip. */}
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

      {gate && (
        <ParentGateDialog
          childId={child.id}
          ageBand={details?.ageBand}
          onClose={() => setGate(false)}
        />
      )}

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
    </div>
  );
}
