import { useId, useState, type ReactNode } from "react";
import {
  LINE_RULES,
  PLANETS,
  SWITCHES,
  emptyItem,
  isMoney,
  lessPercent,
  limitLabel,
  parsed,
  type DraftItem,
  type DraftLimits,
  type DraftPlan,
  type LineRule,
  type PlanSettings,
  type Problem,
} from "@/features/admin/utils/plan-settings";
import { type PlanText } from "@/features/admin/utils/subscriptions";
import { fill } from "@/shared/utils/auth-rules";
import { CloseIcon, PlusIcon, TrashIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { formatMoney } from "@/shared/utils/money";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { CardFrame, type CardLook } from "@/features/parent/components/subscription/plan-card";

// A plan's card that is changed where it stands (docs/contracts/admin-plans.md): every word, number
// and switch on it is a field. What is allowed always comes from the API.

export type Language = "en" | "ar";
type Range = [number, number];
/** What a field with a number needs: which ones are wrong. */
export type NumberFields = { wrong: Record<string, Problem> };
/** What all the fields of the page need. */
export type Editing = NumberFields & {
  /** The language the words are typed in. */
  language: Language;
  limits: PlanSettings["limits"];
  kinds: PlanSettings["kinds"];
  /** Save was pressed: also say which words are missing. */
  tried: boolean;
};

const DOLLAR = "$",
  PERCENT = "%",
  MINUS = "−",
  PLUS = "+",
  ENDLESS = "∞";
/** The first number after "Unlimited". */
const FIRST = 1;
const FIRST_MINUTES = 30;

/** Looks like the text it changes, with a faint line under it that says it can be typed over. */
const TEXT = `min-w-0 rounded-md border border-transparent border-b-line bg-transparent text-ink hover:border-control hover:bg-surface focus:border-primary focus:bg-surface aria-[invalid=true]:border-danger ${FOCUS_RING}`;
/** A box to type in. */
const INLINE = `min-w-0 rounded-lg border border-control bg-surface text-ink hover:border-control-hover focus:border-primary aria-[invalid=true]:border-danger ${FOCUS_RING}`;
const SMALL_BUTTON = `inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-bold text-primary hover:bg-secondary disabled:text-ink-disabled ${FOCUS_RING}`;
const ICON_BUTTON = `grid size-9 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-danger disabled:text-ink-disabled ${FOCUS_RING}`;

const useWords = () => {
  const { dict, locale } = useI18n();
  return { t: dict.admin.plans, words: dict.subscription, locale };
};

function Wrong({ id, children }: { id: string; children: string | undefined }) {
  return children ? (
    <p id={id} className="text-xs leading-5 font-bold text-danger">
      {children}
    </p>
  ) : null;
}

/** "Enter a number from 1 to 600", with dollars as dollars. */
function useNumberProblem() {
  const { t, locale } = useWords();
  return (name: string, [min, max]: Range) => {
    const say = (value: number) =>
      isMoney(name) ? formatMoney(locale, value, false) : formatNumber(locale, value);
    return fill(t.between, { min: say(min), max: say(max) });
  };
}

type WordsProps = {
  field: string;
  label: string;
  value: PlanText;
  max: number;
  editing: Editing;
  placeholder?: string;
  className?: string;
  onChange: (value: PlanText) => void;
};

/** Words in the language that is being typed. It says when the other language is still missing. */
export function Words({
  field,
  label,
  value,
  max,
  editing: { language, wrong, tried },
  placeholder,
  className = "",
  onChange,
}: WordsProps) {
  const { t } = useWords();
  const other = language === "en" ? "ar" : "en";
  const problem = (["en", "ar"] as const).some((name) => wrong[`${field}.${name}`] === "twice")
    ? t.twice
    : !tried
      ? undefined
      : wrong[`${field}.${language}`]
        ? t.needed
        : wrong[`${field}.${other}`] && fill(t.alsoIn, { language: t.languages[other] });
  const id = `${field}.words`;
  return (
    <div className="min-w-0 flex-1">
      <textarea
        id={id}
        rows={(value[language] || placeholder || "").length > 24 ? 2 : 1}
        aria-label={`${label} (${t.languages[language]})`}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-error` : undefined}
        dir={language === "ar" ? "rtl" : "ltr"}
        lang={language}
        maxLength={max}
        placeholder={placeholder}
        value={value[language]}
        className={`-mx-2 block field-sizing-content w-[calc(100%+1rem)] resize-none px-2 py-1 ${TEXT} ${className}`}
        // One line of a card has no line breaks
        onChange={(event) =>
          onChange({ ...value, [language]: event.target.value.replace(/\n/g, " ") })
        }
      />
      <Wrong id={`${id}-error`}>{problem}</Wrong>
    </div>
  );
}

type AmountProps = {
  field: string;
  /** Money when it ends with "Cents". */
  name?: string;
  label: string;
  value: string | null;
  range: Range;
  step?: number;
  unit?: string;
  editing: NumberFields;
  /** The number that comes back after "Unlimited". Without it there has to be a number. */
  first?: number;
  onChange: (value: string | null) => void;
};

/** A number with − and +, and "Unlimited" where a plan can have it. */
export function Amount({
  field,
  name = "count",
  label,
  value,
  range,
  step = 1,
  unit,
  editing,
  first,
  onChange,
}: AmountProps) {
  const { t } = useWords();
  const say = useNumberProblem();
  const [before, keep] = useState(String(first ?? ""));
  const problem = editing.wrong[field] ? say(name, range) : undefined;
  const [min, max] = isMoney(name) ? [range[0] / 100, range[1] / 100] : range;
  const now = Number(value);
  const move = (by: number) => {
    if (value === null) return onChange(before);
    // 30, 35, 40 and not 31, 36, 41
    const next =
      by > 0 ? Math.floor(now / step) * step + step : Math.ceil(now / step) * step - step;
    onChange(String(Math.min(max, Math.max(min, Number.isFinite(next) ? next : min))));
  };
  const button = (text: string, by: number, sign: string, end: boolean) => (
    <button
      type="button"
      aria-label={fill(text, { label })}
      disabled={end}
      className={`grid size-9 shrink-0 place-items-center text-lg font-bold text-primary hover:bg-secondary disabled:text-ink-disabled ${FOCUS_RING}`}
      onClick={() => move(by)}
    >
      {sign}
    </button>
  );
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <div
          dir="ltr"
          className={`inline-flex h-9 items-center overflow-hidden rounded-lg border bg-surface ${problem ? "border-danger" : "border-control"}`}
        >
          {button(t.less, -1, MINUS, value !== null && now <= min)}
          {isMoney(name) && <span className="text-sm font-bold text-ink-muted">{DOLLAR}</span>}
          <input
            id={field}
            aria-label={label}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${field}-error` : undefined}
            inputMode={isMoney(name) ? "decimal" : "numeric"}
            autoComplete="off"
            maxLength={8}
            placeholder={value === null ? ENDLESS : ""}
            value={value ?? ""}
            className={`h-full w-12 bg-transparent text-center text-base font-bold text-ink placeholder:text-ink ${FOCUS_RING}`}
            onChange={(event) => onChange(event.target.value)}
          />
          {unit && <span className="text-sm font-bold text-ink-muted">{unit}</span>}
          {button(t.more, 1, PLUS, value !== null && now >= max)}
        </div>
        {first !== undefined && (
          <button
            type="button"
            aria-label={`${t.unlimited}: ${label}`}
            aria-pressed={value === null}
            className={`min-h-9 rounded-lg border px-2.5 text-xs font-bold ${FOCUS_RING} ${
              value === null
                ? "border-primary bg-primary text-on-primary"
                : "border-control bg-surface text-ink-muted hover:border-control-hover hover:text-ink"
            }`}
            onClick={() => {
              if (value === null) return onChange(before);
              if (value && !problem) keep(value);
              onChange(null);
            }}
          >
            {t.unlimited}
          </button>
        )}
      </div>
      <Wrong id={`${field}-error`}>{problem}</Wrong>
    </div>
  );
}

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="relative flex min-h-9 cursor-pointer items-center justify-between gap-3 text-sm leading-5 font-medium text-ink">
      {label}
      <input
        type="checkbox"
        role="switch"
        className="peer absolute inset-0 z-1 cursor-pointer opacity-0"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        className="flex h-6 w-11 shrink-0 items-center rounded-full bg-control p-0.5 peer-checked:bg-primary peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus after:size-5 after:rounded-full after:bg-surface after:transition-transform peer-checked:after:translate-x-5 motion-reduce:after:transition-none rtl:peer-checked:after:-translate-x-5"
      />
    </label>
  );
}

/** One limit: what the card calls it, and its number. */
function LimitRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <li className="space-y-2 py-3 first:pt-0">
      {label}
      {children}
    </li>
  );
}

function LimitAmount({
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
