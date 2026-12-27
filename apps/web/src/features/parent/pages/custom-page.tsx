import { Button, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useState } from "react";
import { Link, Navigate } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import {
  BookOpenIcon,
  CheckIcon,
  GraduationCapIcon,
  HeartIcon,
  PlayIcon,
  SparklesIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { keepDraft, keptDraft } from "@/features/parent/utils/custom-draft";
import { formatDiscount, formatMoney } from "@/shared/utils/money";
import { FIRST_MINUTES, customPrice, hasPicked, picksOf, planToSearch } from "@/shared/utils/plans";
import {
  type Cycle,
  type Picked,
  type Planet,
  MINUTES_STEP,
  PLANETS,
} from "@/shared/api/subscription-api";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSession } from "@/shared/session/session-store";
import {
  CARD_CLASS,
  Heading,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";

// Build your own plan (Figma "Parent Dashboard", section 12, Custom plan): every planet, the time on
// it, the sessions and the extras are picked by themselves, for each child. The price follows each
// choice, worked out from the API's rates. What is paid is always the API's own number.

const PLANET_ICONS: Record<Planet, typeof BookOpenIcon> = {
  quran: BookOpenIcon,
  arabic: GraduationCapIcon,
  faith: HeartIcon,
  character: SparklesIcon,
  story: PlayIcon,
};
const EXTRAS = ["teacherReview", "levelUp"] as const;

export function Component() {
  const { dict, locale } = useI18n();
  const words = dict.subscription;
  const t = words.custom;
  const { billing, catalog } = useBilling();
  const home = useSubscriptionHome();
  const rates = catalog.custom;
  // What was picked before in this tab; without it, the custom plan the family already has is where it starts
  const mine = billing.subscription?.plan.key === "custom" ? billing.subscription.plan : undefined;
  const id = useId();
  const session = useSession();
  const userId = session.status === "signed-in" ? session.account.userId : "";
  const [kept] = useState(() => keptDraft(userId, mine));
  const [picked, setPicked] = useState<Picked>(() => ({ ...picksOf(mine), ...kept }));
  const [children, setChildren] = useState(kept?.children ?? mine?.children ?? 1);
  const [cycleKey, setCycleKey] = useState<Cycle>(kept?.cycle ?? mine?.cycle ?? "monthly");
  const cycle = catalog.cycles.find((item) => item.key === cycleKey);
  const { months, discount } = cycle ?? { months: 1, discount: 0 };
  const price = customPrice(rates, picked, { children, discount, months });
  const ready = hasPicked(picked);
  const choice = { key: "custom", cycle: cycleKey, children, ...picked };
  useEffect(() => keepDraft(userId, mine, choice));
  // Only whole steps are sold
  const mostMinutes = Math.floor(rates.maxMinutes / MINUTES_STEP) * MINUTES_STEP;
  const money = (cents: number) => formatMoney(locale, cents, false);
  const pick = (next: Partial<Picked>) => setPicked((now) => ({ ...now, ...next }));

  if (rates.hidden && !mine) return <Navigate to={`${home}/plans`} replace />;

  function setMinutes(planet: Planet, minutes: number | undefined) {
    const planets = { ...picked.planets };
    if (minutes) planets[planet] = minutes;
    else delete planets[planet];
    pick({ planets });
  }

  // The plans page shows what changes for a family with a plan; the others go on to the checkout.
  const next = `${home}/plans?${planToSearch(choice)}`;
  const live = billing.subscription?.status;
  const to =
    live === "active" || live === "trialing" || live === "cancelled"
      ? next
      : next.replace("/plans?", "/review?");
  const sessions = [
    {
      name: "oneToOne",
      label: t.oneToOneLabel,
      cents: rates.oneToOneCents,
      most: rates.maxOneToOne,
    },
    { name: "groupSessions", label: t.groupLabel, cents: rates.groupCents, most: rates.maxGroup },
  ] as const;

  return (
    <>
      <Heading
        title={t.title}
        intro={t.intro}
        back={{ to: `${home}/plans`, label: words.backToPlans }}
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <section
          aria-label={t.title}
          className={`${CARD_CLASS} lg:p-8 [&>*+*]:border-t [&>*+*]:border-line [&>*+*]:pt-6`}
        >
          <Group
            label={t.tracksLabel}
            hint={`${t.tracksHint} ${fill(t.profileHint, { price: money(rates.childCents) })}`}
            columns=""
          >
            {PLANETS.map((planet) => {
              const minutes = picked.planets[planet];
              const { planetCents, minutesCents } = rates.planets[planet];
              return (
                <div key={planet} className="flex flex-col gap-3">
                  <Choice
                    type="checkbox"
                    Icon={PLANET_ICONS[planet]}
                    checked={minutes !== undefined}
                    onChange={() =>
                      setMinutes(planet, minutes ? undefined : Math.min(FIRST_MINUTES, mostMinutes))
                    }
                  >
                    <span className="grow">{t.planets[planet]}</span>
                    <span className="text-sm font-medium text-ink-muted">
                      {fill(t.planetPrice, {
                        price: money(planetCents),
                        more: money(minutesCents),
                      })}
                    </span>
                  </Choice>
                  {minutes !== undefined && (
                    <div className="ps-4 sm:ps-17">
                      <Stepper
                        label={fill(t.minutesLabel, { planet: t.planets[planet] })}
                        value={minutes}
                        text={plural(locale, minutes, t.minutes)}
                        min={MINUTES_STEP}
                        max={mostMinutes}
                        step={MINUTES_STEP}
                        onChange={(value) => setMinutes(planet, value)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </Group>
          {sessions.map(({ name, label, cents, most }) => (
            <Stepper
              key={name}
              label={label}
              hint={fill(t.sessionsHint, { price: money(cents) })}
              value={picked[name]}
              text={fill(t.sessionsValue, { count: formatNumber(locale, picked[name]) })}
              min={0}
              max={most}
              onChange={(value) => pick({ [name]: value })}
            />
          ))}
          <Group label={t.extrasLabel} columns="sm:grid-cols-2">
            {EXTRAS.map((name) => (
              <Choice
                key={name}
                type="checkbox"
                checked={picked[name]}
                onChange={() => pick({ [name]: !picked[name] })}
              >
                <span className="grow">{t[name]}</span>
                <span className="text-sm font-medium text-ink-muted">
                  {fill(t.monthly, {
                    price: money(name === "levelUp" ? rates.levelUpCents : rates.reviewCents),
                  })}
                </span>
              </Choice>
            ))}
          </Group>
          <Stepper
            label={t.childrenLabel}
            hint={fill(t.childrenHint, { price: money(price.oneChild) })}
            value={children}
            text={plural(locale, children, words.features.children)}
            min={1}
            max={rates.maxChildren}
            onChange={setChildren}
          />
          <Group label={t.durationLabel} columns="sm:grid-cols-3">
            {catalog.cycles.map((item) => (
              <Choice
                key={item.key}
                type="radio"
                name={`${id}-duration`}
                checked={item.key === cycleKey}
                onChange={() => setCycleKey(item.key)}
              >
                {plural(locale, item.months, t.months)}
                {item.discount > 0 && (
                  <span className="rounded-full bg-primary px-2.5 py-0.5 text-caption text-on-primary">
                    {formatDiscount(locale, item.discount)}
                  </span>
                )}
              </Choice>
            ))}
          </Group>
        </section>

        <section aria-labelledby={`${id}-price`} className={`${CARD_CLASS} xl:sticky xl:top-24`}>
          <h2 id={`${id}-price`} className="text-xl leading-7 font-bold text-ink rtl:leading-8">
            {t.yourPrice}
          </h2>
          <dl className="flex flex-col gap-3 rounded-2xl bg-background p-4 text-sm leading-6 font-medium text-ink-muted">
            <PriceRow amount={formatMoney(locale, rates.childCents)}>{t.profileRow}</PriceRow>
            {price.planets.map(({ planet, minutes, cents }) => (
              <PriceRow key={planet} amount={formatMoney(locale, cents)}>
                {fill(t.planetRow, {
                  planet: t.planets[planet],
                  minutes: plural(locale, minutes, t.minutes),
                })}
              </PriceRow>
            ))}
            {picked.oneToOne > 0 && (
              <PriceRow amount={formatMoney(locale, price.oneToOne)}>
                {plural(locale, picked.oneToOne, t.oneToOneCount)}
              </PriceRow>
            )}
            {picked.groupSessions > 0 && (
              <PriceRow amount={formatMoney(locale, price.groupSessions)}>
                {plural(locale, picked.groupSessions, t.groupCount)}
              </PriceRow>
            )}
            {EXTRAS.filter((name) => picked[name]).map((name) => (
              <PriceRow key={name} amount={formatMoney(locale, price[name])}>
                {t[name]}
              </PriceRow>
            ))}
            <PriceRow amount={formatMoney(locale, price.oneChild)} className="font-bold text-ink">
              {t.oneChild}
            </PriceRow>
            {/* Every child has the same, so the price of one is there again for each. */}
            {children > 1 &&
              Array.from({ length: children }, (_, index) => (
                <PriceRow key={index} amount={formatMoney(locale, price.oneChild)}>
                  {fill(t.childRow, { number: formatNumber(locale, index + 1) })}
                </PriceRow>
              ))}
            {children > 1 && (
              <PriceRow amount={formatMoney(locale, price.subtotal)} className="font-bold text-ink">
                {fill(t.allChildren, {
                  children: plural(locale, children, words.features.children),
                })}
              </PriceRow>
            )}
            {discount > 0 && (
              <PriceRow
                amount={formatMoney(locale, -price.saved)}
                className="rounded-lg bg-secondary px-3 py-2 text-on-secondary"
              >
                {fill(t.discountRow, {
                  months: plural(locale, months, t.discountMonths),
                  discount: formatDiscount(locale, discount),
                })}
              </PriceRow>
            )}
          </dl>
          {/* The new price is read out after each choice. */}
          <div role="status" aria-atomic="true" className="flex flex-col gap-1">
            <p className="flex items-baseline gap-1">
              <span className="text-4xl leading-11 font-extrabold text-ink">
                {formatMoney(locale, price.total)}
              </span>
              <span className="text-sm leading-6 font-medium text-ink-muted">
                {words.per.monthly}
              </span>
            </p>
            <p className="text-sm leading-6 font-medium text-ink-muted">
              {months === 1
                ? t.billedMonthly
                : fill(t.billed, {
                    amount: formatMoney(locale, price.billed),
                    months: plural(locale, months, t.months),
                  })}
            </p>
          </div>
          {ready ? (
            <Link to={to} className={buttonClasses("primary", "md", true)}>
              {t.continue}
            </Link>
          ) : (
            <Button fullWidth disabled>
              {t.continue}
            </Button>
          )}
          <p className="text-xs leading-5 font-medium text-ink-muted">
            {ready ? t.updatesLive : t.pickTrack}
          </p>
        </section>
      </div>
    </>
  );
}

type GroupProps = { label: string; hint?: string; columns: string; children: ReactNode };

function Group({ label, hint, columns, children }: GroupProps) {
  return (
    // A fieldset draws its legend over its own border, so the line above is this box's
    <div>
      <fieldset>
        <legend className="mb-3 leading-6 font-bold text-ink">{label}</legend>
        {hint && <p className="-mt-2 mb-3 text-sm leading-6 font-medium text-ink-muted">{hint}</p>}
        <div className={`grid gap-3 ${columns}`}>{children}</div>
      </fieldset>
    </div>
  );
}

type ChoiceProps = {
  type: "checkbox" | "radio";
  name?: string;
  Icon?: typeof BookOpenIcon;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
};

/** A tile to tick, or one of several to choose from. */
function Choice({ type, name, Icon, checked, onChange, children }: ChoiceProps) {
  return (
    // The border is drawn inside (a ring), so a chosen tile keeps its size.
    <label className="relative flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl bg-surface px-4 py-3 leading-6 font-bold text-ink inset-ring inset-ring-[var(--tibyan-border)] hover:bg-surface-muted has-checked:bg-background has-checked:inset-ring-2 has-checked:inset-ring-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
      <input type={type} name={name} checked={checked} onChange={onChange} className="sr-only" />
      {Icon && (
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary"
        >
          <Icon className="size-5" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">{children}</span>
      <span
        aria-hidden="true"
        className={`grid size-6 shrink-0 place-items-center border-2 ${
          type === "radio" ? "rounded-full" : "rounded-lg"
        } ${checked ? "border-primary bg-primary text-on-primary" : "border-control bg-surface"}`}
      >
        {checked && <CheckIcon className="size-4" />}
      </span>
    </label>
  );
}

type StepperProps = {
  label: string;
  hint?: string;
  value: number;
  text: string;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
};

function Stepper({ label, hint, value, text, min, max, step: by = 1, onChange }: StepperProps) {
  const t = useI18n().dict.subscription.custom;
  const id = useId();

  const step = (change: number, sign: string, name: string) => {
    // Never past the end, also when it was lowered since the family bought its plan
    const next = change < 0 ? Math.min(max, value + change) : value + change;
    const off = next < min || next > max;
    return (
      // At the limit it stays focusable, so the keyboard does not lose its place.
      <button
        type="button"
        aria-label={fill(name, { label })}
        aria-disabled={off || undefined}
        onClick={() => {
          if (!off) onChange(next);
        }}
        className={`grid size-11 shrink-0 place-items-center rounded-full border border-[var(--tibyan-border)] bg-surface text-xl leading-none font-bold text-ink hover:bg-surface-muted aria-disabled:cursor-not-allowed aria-disabled:text-ink-disabled aria-disabled:hover:bg-surface ${FOCUS_RING}`}
      >
        <span aria-hidden="true">{sign}</span>
      </button>
    );
  };

  return (
    <div
      role="group"
      aria-labelledby={id}
      aria-describedby={hint && `${id}-hint`}
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3"
    >
      <div className="flex max-w-md flex-col gap-1">
        <p id={id} className="leading-6 font-bold text-ink">
          {label}
        </p>
        {hint && (
          <p id={`${id}-hint`} className="text-sm leading-6 font-medium text-ink-muted">
            {hint}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 rounded-full border border-line bg-background p-1.5">
        {step(-by, "−", t.less)}
        <span aria-live="polite" className="min-w-24 text-center leading-6 font-bold text-ink">
          {text}
        </span>
        {step(by, "+", t.more)}
      </div>
    </div>
  );
}

type PriceRowProps = { amount: string; className?: string; children: ReactNode };

function PriceRow({ amount, className = "", children }: PriceRowProps) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${className}`}>
      <dt>{children}</dt>
      <dd className={`shrink-0 font-bold ${className ? "" : "text-ink"}`}>{amount}</dd>
    </div>
  );
}
