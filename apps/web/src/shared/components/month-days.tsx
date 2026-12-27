import { type Locale } from "@/shared/i18n/config";
import { shortDay } from "@/shared/utils/session-format";
import { type CalendarDay } from "@/shared/utils/weekly-time";

/** A day of a month's calendar: a 40px circle, unavailable when no teacher is free. */
export function DayButton({
  locale,
  cell,
  today,
  chosen,
  free,
  onDay,
}: {
  locale: Locale;
  cell: CalendarDay;
  today: boolean;
  chosen: boolean;
  free: boolean;
  onDay: (day: CalendarDay) => void;
}) {
  return (
    <button
      type="button"
      disabled={!free}
      aria-pressed={chosen}
      aria-current={today ? "date" : undefined}
      aria-label={shortDay(locale, cell)}
      onClick={() => onDay(cell)}
      className={[
        "mx-auto grid size-10 place-items-center rounded-full",
        "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
        // Chosen: filled primary. Today: a 2px primary ring, Label. Others: Body Small.
        chosen
          ? "bg-primary leading-6 font-bold"
          : today
            ? "border-2 border-primary leading-6 font-bold"
            : "text-sm leading-[22px] font-medium",
        chosen ? "text-on-primary" : free ? "text-ink" : "text-ink-disabled",
        free ? (chosen ? "" : "hover:bg-surface-muted") : "cursor-not-allowed",
      ].join(" ")}
    >
      {new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : locale).format(cell.day)}
    </button>
  );
}
