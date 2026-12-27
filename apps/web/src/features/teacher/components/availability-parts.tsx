import { type ReactNode, useEffect, useId, useRef } from "react";
import { CloseIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import type { CalendarDay } from "@/shared/utils/weekly-time";
import type { TeacherBooking } from "@/features/teacher/api/bookings-api";
import { useI18n } from "@/shared/i18n/locale-data";

// Parts of Availability (Figma "Teacher Dashboard", sections 2 and 2b): the "Your usual hours"
// card, the booked session sheet with its Google Meet link, the cancel question, and the phone's
// day list that takes the grid's place under the tablet size.

/** What a booked hour opens: its lesson and the day it falls on in the week shown. */
export type OpenLesson = { booking: TeacherBooking; day: CalendarDay };

/**
 * Sheet · Booked session: a side sheet from the tablet size, a bottom sheet on phones. Built on the
 * native <dialog>, as the design system's Dialog, so focus, Escape and the inert page come free.
 */
export function Sheet({
  open,
  onClose,
  title,
  closeLabel,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className={[
        "fixed start-0 end-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto",
        "rounded-t-[28px] border-0 bg-surface p-0 text-ink",
        "md:start-auto md:top-0 md:h-dvh md:max-h-none md:w-[440px] md:rounded-none",
        "shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent)]",
        "backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]",
      ].join(" ")}
    >
      <div className="flex flex-col gap-6 p-6">
        <span
          aria-hidden="true"
          className="-mt-3 h-1 w-12 self-center rounded-full bg-[var(--tibyan-border)] md:hidden"
        />
        <div className="flex items-center justify-between gap-4">
          <h2 id={titleId} className="text-2xl leading-8 font-bold">
            {title}
          </h2>
          <button
            type="button"
            aria-label={closeLabel}
            onClick={() => ref.current?.close()}
            className={`-me-2 grid size-11 shrink-0 place-items-center rounded-control text-on-secondary hover:bg-background ${FOCUS_RING}`}
          >
            <CloseIcon className="size-6" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function SheetFact({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-on-secondary"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="text-sm leading-[22px] font-medium text-ink-muted">{label}</span>
        <span className="leading-6 font-bold text-ink">{value}</span>
      </div>
    </div>
  );
}

/** A booked hour's words: only the session's title, or "Booked" until the teacher gives one. */
export function BookedLabel({ title, compact }: { title?: string | null; compact?: boolean }) {
  const { dict } = useI18n();
  const t = dict.teacher.availability;
  return (
    <bdi
      aria-hidden="true"
      className={`block min-w-0 truncate ${compact ? "text-xs font-bold" : "text-sm font-bold"}`}
    >
      {title?.trim() || t.booked}
    </bdi>
  );
}
