import { type ReactNode, useEffect, useRef } from "react";
import { CloseIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";

/**
 * Button, Variant Danger (1849:207915): the error tint and text, the 4px bottom edge in the text's
 * colour; 56px tall, 24px at each side. Grey, with no edge, when it may not be pressed yet.
 */
export const DANGER_BUTTON = `inline-flex min-h-control items-center justify-center gap-2 rounded-button bg-danger-tint px-6 pb-1 leading-5 font-bold text-danger shadow-[inset_0_-4px_0_var(--tibyan-danger)] hover:brightness-[0.98] disabled:cursor-not-allowed [&:disabled:not([aria-busy=true])]:bg-action-disabled [&:disabled:not([aria-busy=true])]:text-action-disabled-text [&:disabled:not([aria-busy=true])]:shadow-none ${FOCUS_RING}`;

/** A pop-up's close button: ghost, round, the touch target, a 24px brand x at the top end. */
export function DialogClose({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`absolute end-3 top-3 grid size-12 place-items-center rounded-full text-primary hover:bg-background ${FOCUS_RING}`}
    >
      <CloseIcon className="size-6" />
    </button>
  );
}

type DashboardDialogProps = {
  open: boolean;
  labelledBy: string;
  width: string;
  /** Escape closes the dialog only when it may be closed; the first-visit consent may not. */
  onEscape?: () => void;
  children: ReactNode;
};

/**
 * The dashboard's pop-ups (Privacy and consent, Delete profile): the surface, card radius, a
 * subtle border and Elevation/4, over the 60% scrim, 24px padding and 16px between blocks. A
 * native modal <dialog>: the browser keeps focus inside and makes the page behind inert. On
 * phones it sits at the bottom, the full width.
 */
export function DashboardDialog({
  open,
  labelledBy,
  width,
  onEscape,
  children,
}: DashboardDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        event.preventDefault();
        onEscape?.();
      }}
      className={[
        "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] rounded-card border border-line bg-surface p-0 text-ink",
        "max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none",
        "shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_4px_12px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]",
        "backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]",
        "motion-safe:open:animate-dialog-in motion-reduce:open:animate-fade-in",
        width,
      ].join(" ")}
    >
      {open && <div className="flex flex-col gap-4 p-6">{children}</div>}
    </dialog>
  );
}
