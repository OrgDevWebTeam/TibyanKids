import {
  type Limit,
  type Range,
  DISCOUNTS,
  PLANETS,
  PLANET_RATES,
  type Rate,
} from "@/features/admin/utils/plan-types";
import {
  type PlansDraft,
  CUSTOM,
  rangeOf,
  type DraftCustom,
  type Edits,
} from "@/features/admin/utils/plan-draft";
import type { ReactNode } from "react";
import { useI18n } from "@/shared/i18n/locale-data";
import { Amount, Switch, Words, type Editing } from "@/features/admin/components/plan-fields";

const PANEL = "min-w-0 space-y-5 rounded-card border border-line bg-surface p-5 lg:p-6";

const PERCENT = "%";

type CustomPlanProps = {
  now: PlansDraft;
  limits: Record<Limit, Range>;
  editing: Editing;
  setCustom: (next: Partial<DraftCustom>) => void;
  group: (title: string, children: ReactNode) => ReactNode;
  rate: (name: Rate, label?: string) => ReactNode;
  columns: string;
};

/** What a custom plan costs, part by part. */
export function CustomPlan({
  now,
  limits,
  editing,
  setCustom,
  group,
  rate,
  columns,
}: CustomPlanProps) {
  const { dict, locale } = useI18n();
  const t = dict.admin.plans;
  const words = dict.subscription;
  return (
    <section aria-label={now.custom.name[locale].trim() || t.custom} className={PANEL}>
      <div className="max-w-md">
        <Words
          field={`${CUSTOM}.name`}
          label={t.fields.name}
          value={now.custom.name}
          max={limits.name[1]}
          editing={editing}
          className="text-xl leading-7 font-extrabold rtl:leading-8"
          onChange={(name) => setCustom({ name })}
        />
        <p className="px-0.5 text-sm text-ink-muted">{t.customHelp}</p>
      </div>
      {group(
        words.custom.tracksLabel,
        <ul className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-5">
          {PLANETS.map((planet) => (
            <li key={planet} className="space-y-4 rounded-2xl border border-line bg-background p-4">
              <h4 className="font-extrabold text-ink">{words.custom.planets[planet]}</h4>
              {PLANET_RATES.map((name) => rate(`${planet}.${name}`, t.rates[name]))}
            </li>
          ))}
        </ul>,
      )}
      {group(
        t.rates.sessions,
        <div className={columns}>
          {rate("oneToOneCents")}
          {rate("maxOneToOne")}
          {rate("groupCents")}
          {rate("maxGroup")}
        </div>,
      )}
      {group(
        t.rates.child,
        <div className={columns}>
          {rate("childCents")}
          {rate("reviewCents")}
          {rate("levelUpCents")}
        </div>,
      )}
      {group(
        t.rates.most,
        <div className={columns}>
          {rate("maxChildren")}
          {rate("maxMinutes")}
        </div>,
      )}
      <div className="max-w-sm border-t border-line pt-3">
        <Switch
          label={t.sold}
          checked={!now.custom.hidden}
          onChange={(shown) => setCustom({ hidden: !shown })}
        />
      </div>
    </section>
  );
}

type DiscountsProps = {
  labelled: (label: string, field: ReactNode) => ReactNode;
  now: PlansDraft;
  limits: Record<Limit, Range>;
  editing: Editing;
  change: (next: Partial<Edits>) => void;
};

/** How much less a longer plan costs. */
export function Discounts({ labelled, now, limits, editing, change }: DiscountsProps) {
  const { dict } = useI18n();
  const t = dict.admin.plans;
  return (
    <section aria-labelledby="longer" className={PANEL}>
      <div>
        <h2 id="longer" className="text-xl leading-7 font-extrabold">
          {t.discounts}
        </h2>
        <p className="text-sm text-ink-muted">{t.discountsHelp}</p>
      </div>
      <div className="flex flex-wrap gap-x-10 gap-y-5">
        {DISCOUNTS.map((name) =>
          labelled(
            t.fields[name],
            <Amount
              field={name}
              label={t.fields[name]}
              value={now.discounts[name]}
              range={rangeOf(name, limits)}
              step={5}
              unit={PERCENT}
              editing={editing}
              onChange={(value) => change({ discounts: { ...now.discounts, [name]: value ?? "" } })}
            />,
          ),
        )}
      </div>
    </section>
  );
}
