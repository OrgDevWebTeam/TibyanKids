import { type ReactNode, useEffect, useRef } from "react";

type Props = {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  /** Tailwind width classes; the design's dialogs are 560px and 760px wide. */
  width: string;
  children: ReactNode;
};

/** The pop-up of the sessions pages; a sheet on phones. */
export function SessionDialog({ open, onClose, labelledBy, width, children }: Props) {
  // A native <dialog>: the browser keeps the focus inside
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
      onClose={(event) => {
        // The browser tells a frame late: the pop-up may be open again by then
        if (!event.currentTarget.open) onClose();
      }}
      className={[
        "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] rounded-card border-0 bg-surface p-0 text-ink",
        "max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none",
        "shadow-[0_12px_24px_-4px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]",
        "backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]",
        "motion-safe:open:animate-dialog-in motion-reduce:open:animate-fade-in",
        width,
      ].join(" ")}
    >
      {open && children}
    </dialog>
  );
}
