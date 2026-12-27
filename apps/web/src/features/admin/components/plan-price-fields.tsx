import type { Problem, DraftPlan } from "@/features/admin/utils/plan-draft";
import { lessPercent } from "@/features/admin/utils/plan-settings";
import { fill } from "@/shared/utils/auth-rules";
import { formatMoney } from "@/shared/utils/money";
import { DOLLAR, TEXT, useWords, Wrong } from "./plan-fields";

type PriceFieldsProps = {
  free: boolean;
  id: string;
  wrong: Record<string, Problem>;
  plan: DraftPlan;
  onChange: (change: Partial<DraftPlan>) => void;
  priceProblem: string;
  percent: number | undefined;
  cents: number | undefined;
};

/** What the plan costs. */
export function PriceFields({
  free,
  id,
  wrong,
  plan,
  onChange,
  priceProblem,
  percent,
  cents,
}: PriceFieldsProps) {
  const { t, words, locale } = useWords();
  return (
    <div className="space-y-1">
      <p className="flex flex-wrap items-baseline gap-x-1.5">
        {free ? (
          <span className="text-[2.5rem] leading-12 font-extrabold text-ink">
            {formatMoney(locale, 0, false)}
          </span>
        ) : (
          <span
            dir="ltr"
            className="inline-flex items-baseline text-[2.5rem] leading-12 font-extrabold text-ink"
          >
            {DOLLAR}
            <input
              id={`${id}.price`}
              aria-label={t.fields.monthlyCents}
              aria-invalid={wrong[`${id}.price`] ? true : undefined}
              aria-describedby={wrong[`${id}.price`] ? `${id}.price-error` : undefined}
              inputMode="decimal"
              autoComplete="off"
              maxLength={7}
              value={plan.price}
              style={{ width: `${Math.max(2, plan.price.length) + 0.6}ch` }}
              className={`px-1 ${TEXT}`}
              onChange={(event) => onChange({ price: event.target.value })}
            />
          </span>
        )}
        <span className="text-sm leading-6 font-medium text-ink-muted">{words.per.monthly}</span>
      </p>
      <Wrong id={`${id}.price-error`}>{wrong[`${id}.price`] && priceProblem}</Wrong>
      {free ? (
        <p className="text-xs leading-5 font-medium text-ink-muted">{t.freeHelp}</p>
      ) : (
        percent !== undefined &&
        percent > 0 &&
        cents !== undefined && (
          <p className="text-sm font-bold text-success">
            {fill(t.parentsPay, {
              amount: formatMoney(locale, lessPercent(cents, percent), false),
            })}
          </p>
        )
      )}
    </div>
  );
}
