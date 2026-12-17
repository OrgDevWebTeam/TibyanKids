import { Button, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useId, useState } from "react";
import { Link } from "react-router";
import { fill } from "@/features/auth/auth-rules";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { formatDiscount, formatMoney } from "@/features/subscription/money";
import { customPrice, planToSearch } from "@/features/subscription/plans";
import { type Cycle, type Track, TRACKS } from "@/features/subscription/subscription-api";
import { formatNumber, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { CARD_CLASS, Heading, useBilling, useSubscriptionHome } from "./parts";

// Build your own plan (Figma "Parent Dashboard", section 12, Custom plan): the price follows each
// choice, worked out from the API's rates. What is paid is always the API's own number.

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
      <section aria-label={t.title} className={CARD_CLASS}>
        <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-6">
            <Group label={t.tracksLabel}>
              {TRACKS.map((track) => (
                <Chip
                  key={track}
                  type="checkbox"
                  checked={tracks.includes(track)}
                  onChange={() => toggle(track)}
                >
                  {t.tracks[track]}
                </Chip>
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
            <Group label={t.durationLabel}>
              {catalog.cycles.map((item) => (
                <Chip
                  key={item.key}
                  type="radio"
                  name={`${id}-duration`}
                  checked={item.key === cycleKey}
                  onChange={() => setCycleKey(item.key)}
                >
                  {plural(locale, item.months, t.months)}
                  {item.discount > 0 && ` · ${formatDiscount(locale, item.discount)}`}
                </Chip>
              ))}
            </Group>
          </div>

          <section
            aria-labelledby={`${id}-price`}
            className="flex shrink-0 flex-col gap-4 rounded-button border border-line bg-background p-6 xl:w-95"
          >
            <h3 id={`${id}-price`} className="leading-6 font-bold text-ink">
              {t.yourPrice}
            </h3>
            <dl className="flex flex-col gap-3 rounded-2xl bg-surface p-4 text-sm leading-6 font-medium text-ink-muted">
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
      </section>
    </>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-3 leading-6 font-bold text-ink">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

type ChipProps = {
  type: "checkbox" | "radio";
  name?: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
};

function Chip({ type, name, checked, onChange, children }: ChipProps) {
  return (
    // The border is drawn inside (a ring), so a chosen chip keeps its size.
    <label className="relative inline-flex min-h-12 cursor-pointer items-center rounded-full bg-surface px-4 leading-6 font-medium text-ink inset-ring inset-ring-[var(--tibyan-border)] hover:bg-surface-muted has-checked:bg-secondary has-checked:text-on-secondary has-checked:inset-ring-2 has-checked:inset-ring-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
      <input type={type} name={name} checked={checked} onChange={onChange} className="sr-only" />
      {children}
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
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-1">
        <p id={id} className="leading-6 font-bold text-ink">
          {label}
        </p>
        {hint && (
          <p id={`${id}-hint`} className="text-sm leading-6 font-medium text-ink-muted">
            {hint}
          </p>
        )}
      </div>
      <div className="flex items-center gap-4">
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
