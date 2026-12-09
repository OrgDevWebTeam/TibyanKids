import { useEffect, useId, useRef } from "react";
import { CloseIcon } from "@tibyan/ui";
import { useI18n } from "@/i18n/locale-data";

// The rotate prompt of the Child World (Figma "Child World · 6–8", section "2.Welcome": "Rotate
// prompt visible on first frame (portrait phones only · hides on rotate)"). The child's screens
// are drawn for a phone held sideways, so a phone held upright gets this Feedback/Modal when the
// screen opens: the scrim (#050313 at 80%), a dialog with the smartphone-rotate badge, "Turn your
// phone!" and a line under it, and a Ghost close button (✕ in color/text/brand, 56px, the 6–8
// touch target) in its top corner. No enter animation; it dissolves out in 200ms (ease-out), as
// the prototype's ✕ and scrim do. It closes when the phone turns sideways, on ✕, on a tap on the
// scrim and on Escape, and does not come back on that screen. Never on tablets and computers.

const UPRIGHT_PHONE = "(orientation: portrait) and (max-width: 767px)";

export function RotatePrompt() {
  const { dict, locale } = useI18n();
  const t = dict.childMode;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const arabic = locale === "ar";

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || typeof dialog.showModal !== "function") return;
    const upright = matchMedia(UPRIGHT_PHONE);
    if (upright.matches) dialog.showModal();
    const onTurn = () => {
      if (!upright.matches && dialog.open) dialog.close();
    };
    upright.addEventListener("change", onTurn);
    return () => {
      upright.removeEventListener("change", onTurn);
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    // A tap on the scrim lands on the dialog itself, outside its content.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className={[
        "m-auto w-[min(30rem,calc(100%-70px))] rounded-dialog border-0 bg-surface p-0 text-ink",
        "shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_4px_12px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]",
        "backdrop:bg-[rgb(5_3_19/0.8)]",
        // Dissolve on close only: no @starting-style, so opening stays instant.
        "transition-[opacity,overlay,display] transition-discrete duration-200 ease-[ease-out] not-open:opacity-0",
        "backdrop:transition-[opacity,overlay,display] backdrop:transition-discrete backdrop:duration-200 backdrop:ease-[ease-out] [&:not([open])::backdrop]:opacity-0",
      ].join(" ")}
    >
      <div className="relative flex flex-col gap-4 p-6">
        <span className="grid size-16 place-items-center rounded-full bg-secondary">
          <SmartphoneRotateIcon className="size-8" />
        </span>
        <h2 id={titleId} className={`text-2xl font-bold ${arabic ? "leading-9" : "leading-8"}`}>
          {t.rotateTitle}
        </h2>
        <p id={bodyId} className="text-ink-muted">
          {t.rotateBody}
        </p>
        <button
          type="button"
          aria-label={t.close}
          onClick={() => ref.current?.close()}
          className="absolute end-2 top-2 grid size-14 place-items-center rounded-full text-link hover:bg-background focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus active:bg-secondary"
        >
          <CloseIcon className="size-6" />
        </button>
      </div>
    </dialog>
  );
}

/** Glyph/smartphone-rotate: a phone and a turning arrow (Lucide style, 2px stroke). */
function SmartphoneRotateIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M8 18h.01M14 3a7 7 0 0 1 7 7m2-3-2 3-3-2M5 8h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z" />
    </svg>
  );
}
