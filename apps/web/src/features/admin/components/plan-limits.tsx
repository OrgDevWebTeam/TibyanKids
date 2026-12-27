import type { ReactNode } from "react";
import type { DraftLimits, DraftPlan } from "@/features/admin/utils/plan-draft";
import { type LineRule, type Limit, type Range, PLANETS } from "@/features/admin/utils/plan-types";
import { type Editing, useWords, Amount } from "./plan-fields";
import { fill } from "@/shared/utils/auth-rules";

/** The first number after "Unlimited". */
const FIRST = 1;
export const FIRST_MINUTES = 30;

/** One limit: what the card calls it, and its number. */
export function LimitRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <li className="space-y-2 py-3 first:pt-0">
      {label}
      {children}
    </li>
  );
}

/** The number of one limit, or no limit. */
export function LimitAmount({
  id,
  field,
  own,
  editing,
  onChange,
}: {
  id: string;
  field: LineRule;
  own: DraftLimits;
  editing: Editing;
  onChange: (own: DraftLimits) => void;
}) {
  const { t } = useWords();
  return (
    <Amount
      field={`${id}.limits.${field}`}
      label={t.limits.fields[field]}
      value={own[field]}
      range={editing.limits[field]}
      first={FIRST}
      editing={editing}
      onChange={(value) => onChange({ ...own, [field]: value })}
    />
  );
}

type MinutesRowProps = {
  id: string;
  plan: DraftPlan;
  limits: Record<Limit, Range>;
  editing: Editing;
  onChange: (change: Partial<DraftPlan>) => void;
};

/** The daily minutes on each planet. */
export function MinutesRow({ id, plan, limits, editing, onChange }: MinutesRowProps) {
  const { t, words } = useWords();
  return (
    <LimitRow
      label={<p className="text-sm leading-5 font-medium text-ink">{t.limits.fields.minutes}</p>}
    >
      <ul className="space-y-2">
        {PLANETS.map((planet) => (
          <li key={planet} className="flex flex-wrap items-center justify-between gap-x-3">
            <span aria-hidden="true" className="text-sm leading-5 text-ink-muted">
              {words.custom.planets[planet]}
            </span>
            <Amount
              field={`${id}.limits.minutes.${planet}`}
              label={fill(t.limits.planetMinutes, { planet: words.custom.planets[planet] })}
              value={plan.limits.minutes[planet]}
              range={limits.minutes}
              step={5}
              first={FIRST_MINUTES}
              editing={editing}
              onChange={(value) =>
                onChange({
                  limits: {
                    ...plan.limits,
                    minutes: { ...plan.limits.minutes, [planet]: value },
                  },
                })
              }
            />
          </li>
        ))}
      </ul>
    </LimitRow>
  );
}
