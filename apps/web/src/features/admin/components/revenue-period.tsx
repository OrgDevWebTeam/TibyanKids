import { field } from "@/features/admin/components/customers/action-fields";
import { NAMED, type Choice, type Days } from "@/features/admin/utils/revenue";
import { CircleAlertIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";

type PeriodChoiceProps = {
  problem: "long" | "future" | "reversed" | null;
  today: string | undefined;
  days: Days;
  enter: (side: "from" | "to", value: string) => void;
  choice: Choice;
  open: (next: Choice) => void;
  named: "month" | "week" | "year" | "all" | undefined;
};

/** The days shown: a named period or two dates. */
export function PeriodChoice({
  problem,
  today,
  days,
  enter,
  choice,
  open,
  named,
}: PeriodChoiceProps) {
  const { t } = useText();
  return (
    <div className="flex flex-wrap items-end gap-3 text-sm font-bold">
      {(["from", "to"] as const).map((side) => {
        const wrong =
          problem === "reversed" || problem === "long"
            ? side === "to"
            : problem === "future" && !!today && days[side] > today;
        return (
          <div key={side} className="w-full sm:w-44">
            <label>
              {t[side]}
              <input
                type="date"
                className={field + (wrong ? " !border-danger" : "")}
                value={days[side]}
                max={today}
                aria-invalid={wrong || undefined}
                aria-describedby={wrong ? "revenue-date-error" : undefined}
                onChange={(e) => enter(side, e.target.value)}
              />
            </label>
          </div>
        );
      })}
      <div className="ms-auto flex flex-wrap items-center gap-2">
        {("from" in choice || choice.period !== "all") && (
          <button type="button" className={link + " me-2"} onClick={() => open({ period: "all" })}>
            {t.showAll}
          </button>
        )}
        {NAMED.map((period) => (
          <button
            key={period}
            type="button"
            aria-pressed={named === period}
            className={
              "rounded-full border border-ink-muted bg-surface px-5 py-3 aria-pressed:border-primary aria-pressed:bg-secondary aria-pressed:text-on-secondary " +
              FOCUS_RING
            }
            onClick={() => open({ period })}
          >
            {t.periods[period]}
          </button>
        ))}
      </div>
      {problem && (
        <p
          id="revenue-date-error"
          role="alert"
          className="flex w-full items-center gap-1 text-danger"
        >
          <CircleAlertIcon className="size-4" />
          {t[problem]}
        </p>
      )}
    </div>
  );
}

export const link = "font-bold text-primary underline " + FOCUS_RING;

/** The words of the revenue page. */
export function useText() {
  const { dict, locale } = useI18n();
  return { t: dict.admin.revenue, admin: dict.admin, locale };
}
