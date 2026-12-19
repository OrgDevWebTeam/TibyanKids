import { Button, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useId, useState } from "react";
import { Link } from "react-router";
import { fill } from "@/features/auth/auth-rules";
import {
  BookOpenIcon,
  CheckIcon,
  GraduationCapIcon,
  HeartIcon,
  SparklesIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { formatDiscount, formatMoney } from "@/features/subscription/money";
import { customPrice, planToSearch } from "@/features/subscription/plans";
import { type Cycle, type Track, TRACKS } from "@/features/subscription/subscription-api";
import { formatNumber, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { CARD_CLASS, Heading, useBilling, useSubscriptionHome } from "./parts";

// Build your own plan (Figma "Parent Dashboard", section 12, Custom plan): the price follows each
// choice, worked out from the API's rates. What is paid is always the API's own number.

const TRACK_ICONS: Record<Track, typeof BookOpenIcon> = {
  quran: BookOpenIcon,
  arabic: GraduationCapIcon,
  faith: HeartIcon,
  stories: SparklesIcon,
};

export function Component() {
  const { dict, locale } = useI18n();
  const words = dict.subscription;
  const t = words.custom;
  const { billing, catalog } = useBilling();
  const home = useSubscriptionHome();
  const rates = catalog.custom;
  // The custom plan the family already has is where it starts
  const mine = billing.subscription?.plan.key === "custom" ? billing.subscription.plan : undefined;
  const id = useId();
  const [tracks, setTracks] = useState<Track[]>(mine?.trackList ?? []);
  const [children, setChildren] = useState(mine?.children ?? 1);
  const [sessions, setSessions] = useState(mine?.sessions ?? 0);
  const [cycleKey, setCycleKey] = useState<Cycle>(mine?.cycle ?? "monthly");
  const cycle = catalog.cycles.find((item) => item.key === cycleKey);
  const { months, discount } = cycle ?? { months: 1, discount: 0 };
  const price = customPrice(rates, { tracks: tracks.length, children, sessions, discount, months });
  const hasTrack = tracks.length > 0;
  const childrenText = plural(locale, children, words.features.children);

  function toggle(track: Track) {
    setTracks((current) =>
      current.includes(track) ? current.filter((item) => item !== track) : [...current, track],
    );
  }

  // The plans page shows what changes for a family with a plan; the others go on to the checkout.
  const next = `${home}/plans?${planToSearch({ key: "custom", cycle: cycleKey, tracks, children, sessions })}`;
  const live = billing.subscription?.status;
  const to =
    live === "active" || live === "trialing" || live === "cancelled"
      ? next
      : next.replace("/plans?", "/review?");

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
          <Group label={t.tracksLabel} columns="sm:grid-cols-2">
            {TRACKS.map((track) => (
              <Choice
                key={track}
                type="checkbox"
                Icon={TRACK_ICONS[track]}
                checked={tracks.includes(track)}
                onChange={() => toggle(track)}
              >
                {t.tracks[track]}
              </Choice>
            ))}
          </Group>
          <Stepper
            label={t.childrenLabel}
            value={children}
            text={childrenText}
            min={1}
            max={rates.maxChildren}
            onChange={setChildren}
          />
          <Stepper
            label={t.sessionsLabel}
            hint={t.sessionsHint}
            value={sessions}
            text={fill(t.sessionsValue, { count: formatNumber(locale, sessions) })}
            min={0}
            max={rates.maxSessions}
            onChange={setSessions}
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
            <PriceRow amount={formatMoney(locale, price.tracksCost)}>
              {fill(t.tracksRow, {
                tracks: plural(locale, tracks.length, t.trackCount),
                children: childrenText,
                price: formatMoney(locale, rates.trackCents, false),
              })}
            </PriceRow>
            <PriceRow amount={formatMoney(locale, price.sessionsCost)}>
              {fill(t.sessionsRow, {
                sessions: plural(locale, sessions, t.sessionCount),
                price: formatMoney(locale, rates.sessionCents, false),
              })}
            </PriceRow>
            <PriceRow amount={formatMoney(locale, price.subtotal)} className="font-bold text-ink">
              {t.subtotal}
            </PriceRow>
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
          {hasTrack ? (
            <Link to={to} className={buttonClasses("primary", "md", true)}>
              {t.continue}
            </Link>
          ) : (
            <Button fullWidth disabled>
              {t.continue}
            </Button>
          )}
          <p className="text-xs leading-5 font-medium text-ink-muted">
            {hasTrack ? t.updatesLive : t.pickTrack}
          </p>
        </section>
      </div>
    </>
  );
}

type GroupProps = { label: string; columns: string; children: ReactNode };

function Group({ label, columns, children }: GroupProps) {
  return (
    // A fieldset draws its legend over its own border, so the line above is this box's
    <div>
      <fieldset>
        <legend className="mb-3 leading-6 font-bold text-ink">{label}</legend>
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
  onChange: (value: number) => void;
};

function Stepper({ label, hint, value, text, min, max, onChange }: StepperProps) {
  const t = useI18n().dict.subscription.custom;
  const id = useId();

  const step = (by: number, sign: string, name: string) => {
    const next = value + by;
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
        {step(-1, "−", t.less)}
        <span aria-live="polite" className="min-w-24 text-center leading-6 font-bold text-ink">
          {text}
        </span>
        {step(1, "+", t.more)}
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
