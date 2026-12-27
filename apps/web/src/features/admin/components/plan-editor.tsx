import { useId } from "react";
import { lessPercent, limitLabel } from "@/features/admin/utils/plan-settings";
import { LINE_RULES, PLANETS, SWITCHES, type LineRule } from "@/features/admin/utils/plan-types";
import {
  emptyItem,
  parsed,
  type DraftItem,
  type DraftPlan,
} from "@/features/admin/utils/plan-draft";
import type { PlanText } from "@/features/admin/utils/subscriptions";
import { fill } from "@/shared/utils/auth-rules";
import { CloseIcon, PlusIcon, TrashIcon } from "@/shared/components/dashboard-icons";
import { formatMoney } from "@/shared/utils/money";
import { formatNumber } from "@/shared/i18n/format";
import { CardFrame, type CardLook } from "@/features/parent/components/subscription/plan-card";
import {
  type Editing,
  DOLLAR,
  PERCENT,
  TEXT,
  INLINE,
  SMALL_BUTTON,
  ICON_BUTTON,
  useWords,
  Wrong,
  useNumberProblem,
  Words,
  Amount,
  Switch,
} from "./plan-fields";
import { FIRST_MINUTES, LimitRow, LimitAmount } from "./plan-limits";

// A plan's card that is changed where it stands (docs/contracts/admin-plans.md): every word, number
// and switch on it is a field. What is allowed always comes from the API.

type PlanEditorProps = {
  /** For a screen reader, and for what deletes it. */
  name: string;
  plan: DraftPlan;
  free: boolean;
  look: CardLook;
  editing: Editing;
  onChange: (change: Partial<DraftPlan>) => void;
  /** Not given for a plan that cannot be deleted. */
  onDelete?: (() => void) | undefined;
};

export function PlanEditor({
  name,
  plan,
  free,
  look,
  editing,
  onChange,
  onDelete,
}: PlanEditorProps) {
  const { t, words, locale } = useWords();
  const { language, limits, kinds, wrong } = editing;
  const { id, items } = plan;
  const heading = useId();
  const cents = parsed("monthlyCents", plan.price);
  const percent = parsed("discount", plan.discount);
  const priceProblem = useNumberProblem()("monthlyCents", limits.monthlyCents);
  const setItem = (item: DraftItem, change: Partial<DraftItem>) =>
    onChange({ items: items.map((it) => (it === item ? { ...it, ...change } : it)) });
  /** The words of a limit: none of its own is the app's. */
  const rename = (rule: LineRule, label: PlanText) => {
    const named = items.find((item) => item.rule === rule);
    const others = items.filter((item) => item !== named);
    const next = { ...(named ?? emptyItem()), rule, label };
    if (!label.en && !label.ar) return onChange({ items: others });
    onChange({ items: named ? items.map((it) => (it === named ? next : it)) : [...items, next] });
  };
  const own = items.filter((item) => !item.rule);

  return (
    <CardFrame {...look} labelledBy={heading} stacked>
      <h2 id={heading} className="sr-only">
        {name}
      </h2>
      {onDelete && (
        <button
          type="button"
          className={`absolute end-4 top-6 ${ICON_BUTTON}`}
          aria-label={fill(t.deleteNamed, { name })}
          onClick={onDelete}
        >
          <TrashIcon className="size-5" />
        </button>
      )}
      <div className="space-y-1">
        <Words
          field={`${id}.name`}
          label={t.fields.name}
          value={plan.name}
          max={limits.name[1]}
          editing={editing}
          placeholder={t.newPlan}
          className="text-2xl leading-8 font-extrabold placeholder:font-bold placeholder:text-ink-muted rtl:leading-9"
          onChange={(name) => onChange({ name })}
        />
        <Words
          field={`${id}.tagline`}
          label={t.fields.tagline}
          value={plan.tagline}
          max={limits.tagline[1]}
          editing={editing}
          placeholder={t.fields.tagline}
          className="text-sm leading-[22px] font-medium text-ink-muted! placeholder:text-ink-muted rtl:leading-6"
          onChange={(tagline) => onChange({ tagline })}
        />
      </div>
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
      <ul aria-label={t.limits.title} className="divide-y divide-line border-t border-line pt-4">
        {LINE_RULES.map((rule) => (
          <LimitRow
            key={rule}
            label={
              <Words
                field={`${items.find((item) => item.rule === rule)?.id ?? `${id}-${rule}`}.label`}
                label={fill(t.renamed, { name: t.limits.fields[rule] })}
                value={items.find((item) => item.rule === rule)?.label ?? { en: "", ar: "" }}
                max={limits.label[1]}
                editing={editing}
                placeholder={limitLabel(rule, kinds)[language]}
                className="text-sm leading-5 font-medium placeholder:text-ink"
                onChange={(label) => rename(rule, label)}
              />
            }
          >
            <LimitAmount
              id={id}
              field={rule}
              own={plan.limits}
              editing={editing}
              onChange={(own) => onChange({ limits: own })}
            />
          </LimitRow>
        ))}
        <LimitRow
          label={
            <p className="text-sm leading-5 font-medium text-ink">{t.limits.fields.minutes}</p>
          }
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
        <li className="space-y-1 py-2">
          {SWITCHES.map((field) => (
            <Switch
              key={field}
              label={t.limits.fields[field]}
              checked={plan.limits[field]}
              onChange={(on) => onChange({ limits: { ...plan.limits, [field]: on } })}
            />
          ))}
        </li>
        {own.map((item, at) => {
          const line = fill(t.line, { number: formatNumber(locale, at + 1) });
          return (
            <li key={item.id} aria-label={line} className="flex items-start gap-3 py-2">
              <Words
                field={`${item.id}.label`}
                label={t.label}
                value={item.label}
                max={limits.label[1]}
                editing={editing}
                placeholder={t.label}
                className="text-sm leading-5 font-medium placeholder:text-ink-muted"
                onChange={(label) => setItem(item, { label })}
              />
              <input
                id={`${item.id}.count`}
                aria-label={t.count}
                aria-invalid={wrong[`${item.id}.count`] ? true : undefined}
                inputMode="numeric"
                autoComplete="off"
                maxLength={5}
                placeholder={t.countShort}
                value={item.count}
                className={`h-[1.875rem] w-12 text-center text-sm font-bold placeholder:font-medium placeholder:text-ink-muted ${INLINE}`}
                onChange={(event) => setItem(item, { count: event.target.value })}
              />
              <button
                type="button"
                className={`-mx-2 -mt-0.5 ${ICON_BUTTON}`}
                aria-label={fill(t.deleteNamed, { name: item.label[language].trim() || line })}
                onClick={() => onChange({ items: items.filter((it) => it !== item) })}
              >
                <CloseIcon className="size-4" />
              </button>
            </li>
          );
        })}
        <li className="pt-2">
          <button
            type="button"
            className={SMALL_BUTTON}
            disabled={items.length >= limits.items[1]}
            onClick={() => onChange({ items: [...items, emptyItem()] })}
          >
            <PlusIcon className="size-4" />
            {t.addItem}
          </button>
        </li>
      </ul>
      {!free && (
        <div className="flex flex-wrap items-center justify-between gap-2 self-start rounded-2xl border border-line bg-background p-3">
          <span className="text-sm font-bold text-ink">{t.fields.discount}</span>
          <Amount
            field={`${id}.discount`}
            label={t.discountLabel}
            value={plan.discount}
            range={limits.discount}
            step={5}
            unit={PERCENT}
            editing={editing}
            onChange={(value) => onChange({ discount: value ?? "" })}
          />
        </div>
      )}
      <div className="row-start-6 self-end border-t border-line pt-3">
        <Switch
          label={free ? t.shown : t.sold}
          checked={!plan.hidden}
          onChange={(shown) => onChange({ hidden: !shown })}
        />
      </div>
    </CardFrame>
  );
}
