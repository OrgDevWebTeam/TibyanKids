import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { childPicture } from "@/shared/utils/avatars";
import { useChildPhotos } from "@/shared/utils/child-photos";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ActiveChild, clearActiveChild, getSession } from "@/shared/session/session-store";
import type { ChildSummary } from "@/features/child/utils/child-summary";
import type { ChildPinState } from "@/features/child/pages/child-pin-page";
import { ParentGateDialog } from "./parent-gate-dialog";
import { ChildChip, MenuPanel, LogOutDialog } from "./child-menu-parts";

/** How long the goodbye shows before the child's PIN screen opens. */
const GOODBYE_MS = 2000;

/** The child's menu: log out, or back to the dashboard with the parent's password. */
export function ChildMenu({ child, summary }: { child: ActiveChild; summary: ChildSummary }) {
  // A child signed in with a QR has no parent on this device, so no way to the dashboard
  const { locale } = useI18n();
  const navigate = useNavigate();
  const { details, rewards } = summary;
  const level = details?.level === null ? null : (rewards?.level ?? details?.level);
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
      <ChildChip
        chip={chip}
        child={child}
        open={open}
        menuId={menuId}
        setOpen={setOpen}
        picture={picture}
        level={level}
        details={details}
      />

      {/* CW/Profile menu · Parent gate: 300px with 64px items, and 262 with 52 on a phone, 8px
          under the chip. */}
      <MenuPanel
        menu={menu}
        menuId={menuId}
        open={open}
        hasParent={hasParent}
        openGate={openGate}
        ask={ask}
      />

      {gate && (
        <ParentGateDialog
          childId={child.id}
          ageBand={details?.ageBand}
          onClose={() => setGate(false)}
        />
      )}

      <LogOutDialog
        dialog={dialog}
        titleId={titleId}
        bodyId={bodyId}
        leaving={leaving}
        title={title}
        child={child}
        logOut={logOut}
      />
    </div>
  );
}
