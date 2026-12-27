import { CheckIcon } from "@/shared/components/dashboard-icons";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import type { WeekDayState } from "@/features/parent/utils/week-overview";

export const shortDay = { weekday: "short", day: "numeric", month: "short" } as const;

type WeeklyWords = ReturnType<typeof useI18n>["dict"]["weekly"];

type DayState = { date: string; state: WeekDayState };

/** "5 active days · 2 rest days" ("5 أيام نشطة · يوما راحة"). */
export function dayCounts(
  locale: ReturnType<typeof useI18n>["locale"],
  t: WeeklyWords,
  days: DayState[],
) {
  const count = (state: WeekDayState) => days.filter((day) => day.state === state).length;
  return `${plural(locale, count("active"), t.activeDays)} · ${plural(locale, count("rest"), t.restDays)}`;
}

/**
 * The week's days, Monday first: a 36px circle each, a check on success/tint when the child
 * learned that day, a dash on secondary for a rest day, a fainter one for a day to come, and the day's short name
 * below.
 */
export function WeekDays({ days }: { days: DayState[] }) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  return (
    <ol className="flex flex-wrap gap-2">
      {days.map((day) => {
        const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
        // Read as "Sun, active" ("أحد، نشط"): the circle says it only by its look.
        const state = `${locale === "ar" ? "، " : ", "}${
          { active: t.dayActive, rest: t.dayRest, upcoming: t.dayUpcoming }[day.state]
        }`;
        return (
          <li key={day.date} className="flex w-9 flex-col items-center gap-2.5">
            <span
              aria-hidden="true"
              className={[
                "grid size-9 place-items-center rounded-full text-sm leading-5 font-bold",
                day.state === "active" && "bg-success-tint text-success",
                day.state === "rest" && "bg-secondary text-primary",
                day.state === "upcoming" && "bg-raised text-ink-muted opacity-60",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {day.state === "active" ? <CheckIcon className="size-4" /> : "–"}
            </span>
            <span className="text-[13px] leading-4 font-medium text-ink-muted">
              {t.days[weekday]}
              <span className="sr-only">{state}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
