import { AlertBanner, Button, buttonClasses } from "@tibyan/ui";
import { useId, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { fill } from "@/features/auth/auth-rules";
import {
  BookOpenIcon,
  CalendarIcon,
  CheckIcon,
  CreditCardIcon,
  LockIcon,
  RotateCcwIcon,
  SparklesIcon,
  UsersIcon,
} from "@/features/dashboard/dashboard-icons";
import { formatMoney } from "@/features/subscription/money";
import {
  changesHere,
  count,
  includedIn,
  isRecommended,
  isStopping,
  planFeatures,
  planFromSearch,
  planToSearch,
  yearlySaving,
} from "@/features/subscription/plans";
import { type Catalog } from "@/features/subscription/subscription-api";
import { useI18n } from "@/i18n/locale-data";
import { CARD, RAISED } from "../parent-settings";
import { ChangeDialog } from "./change-dialog";
import { useBilling, useSubscriptionHome } from "./parts";

// The three plans side by side, monthly or yearly, and the way to a custom one. A family with a plan
// sees what changes in a pop-up (Figma "Parent Dashboard", section 12A, "Change your plan"). One
// without a plan, or whose plan has to be paid first, goes from a plan's button straight to the
// checkout (Mohammad, 19/12). Without a plan this is the Subscription page itself, as Mohammad
// asked (19/12), with one plan recommended and the custom plan under the three.

type Offer = Catalog["plans"][number];

export function PlanPicker() {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const p = t.plans;
  const { billing, catalog } = useBilling();
  const home = useSubscriptionHome();
  const id = useId();
  const { subscription } = billing;
  const [cycle, setCycle] = useState<"monthly" | "yearly">(
    subscription?.plan.cycle === "yearly" ? "yearly" : "monthly",
  );
  // The custom page sends its plan in the address
  const [params] = useSearchParams();
  const [asking, setAsking] = useState(() => planFromSearch(params));
  const asked = changesHere(subscription) ? asking : undefined;
  const yearly = catalog.cycles.find((item) => item.key === "yearly");
  const stopping = isStopping(subscription);
  const choosing = !stopping && !changesHere(subscription);

  return (
    <>
      {stopping && <AlertBanner tone="info">{p.resumeFirst}</AlertBanner>}
      <fieldset className="self-center">
        <legend className="sr-only">{p.cycleLabel}</legend>
        <div className="inline-flex gap-1 rounded-full bg-raised p-1.5">
          {(["monthly", "yearly"] as const).map((item) => (
            <label
              key={item}
              className="flex min-h-12 cursor-pointer items-center gap-2 rounded-full px-5 leading-6 font-bold text-ink-muted has-[:checked]:bg-surface has-[:checked]:text-link has-[:checked]:shadow-[0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
            >
              <input
                type="radio"
                name={`${id}-cycle`}
                checked={cycle === item}
                onChange={() => setCycle(item)}
                className="sr-only"
              />
              {p[item]}
              {item === "yearly" && yearly && (
                <span className="rounded-full bg-primary px-2.5 py-0.5 text-caption text-on-primary">
                  {fill(p.save, { percent: count(locale, yearly.discount) })}
                </span>
              )}
            </label>
          ))}
        </div>
      </fieldset>
      <ul aria-label={p.list} className="grid gap-6 pt-3 xl:grid-cols-3">
        {catalog.plans.map((offer) => (
          <PlanCard
            key={offer.key}
            offer={offer}
            cycle={cycle}
            stopping={stopping}
            checkout={
              choosing ? `${home}/review?${planToSearch({ key: offer.key, cycle })}` : undefined
            }
            onAsk={() => setAsking({ key: offer.key, cycle })}
          />
        ))}
      </ul>
      <CustomPlan />
      {choosing && <Assurances />}
      {asked && !stopping && (
        <ChangeDialog
          key={planToSearch(asked)}
          choice={asked}
          onClose={() => setAsking(undefined)}
        />
      )}
    </>
  );
}

/** The plan a family builds itself: what it picks, the lowest price, and the way there. */
function CustomPlan() {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const p = t.plans;
  const { billing, catalog } = useBilling();
  const home = useSubscriptionHome();
  const id = useId();
  const now = billing.subscription?.plan;
  const mine = now?.key === "custom" ? now : undefined;
  const parts = [
    // In the order of `includedIn`
    { Icon: UsersIcon, label: t.custom.childrenLabel },
    { Icon: BookOpenIcon, label: t.custom.tracksLabel },
    { Icon: CalendarIcon, label: t.custom.sessionsLabel },
  ];

  return (
    <section
      aria-labelledby={id}
      className={`flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between lg:p-8 ${CARD} ${RAISED} ${
        mine ? "border-2 border-primary" : ""
      }`}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={id} className="text-xl leading-7 font-extrabold text-ink rtl:leading-8">
              {p.customTitle}
            </h2>
            {mine && (
              <span className="rounded-full bg-primary px-3 py-1 text-xs leading-5 font-bold text-on-primary">
                {p.current}
              </span>
            )}
          </div>
          <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{p.customBody}</p>
        </div>
        <ul className="flex flex-wrap gap-2">
          {(mine ? includedIn(locale, t, mine) : parts.map(({ label }) => label)).map(
            (label, index) => {
              const Icon = parts[index]?.Icon ?? CheckIcon;
              return (
                <li
                  key={label}
                  className="inline-flex min-h-9 items-center gap-2 rounded-full bg-surface-muted px-3 text-sm leading-5 font-bold text-ink"
                >
                  <Icon className="size-4 shrink-0 text-primary" />
                  {label}
                </li>
              );
            },
          )}
        </ul>
      </div>
      <div className="flex shrink-0 flex-col gap-3 lg:items-end">
        <p className="flex items-baseline gap-1.5">
          {!mine && <span className="text-sm leading-6 font-medium text-ink-muted">{p.from}</span>}
          {/* The lowest price: one track for one child. */}
          <span className="text-[2rem] leading-10 font-extrabold text-ink">
            {formatMoney(locale, mine ? mine.priceCents : catalog.custom.trackCents, false)}
          </span>
          <span className="text-sm leading-6 font-medium text-ink-muted">
            {t.per[mine ? mine.cycle : "monthly"]}
          </span>
        </p>
        <Link to={`${home}/custom`} className={buttonClasses("secondary")}>
          {mine ? p.customEdit : p.customOpen}
        </Link>
      </div>
    </section>
  );
}

/** What a parent wants to know before paying. */
function Assurances() {
  const { plans: p } = useI18n().dict.subscription;
  return (
    <ul className="grid gap-4 md:grid-cols-3">
      {[
        { Icon: LockIcon, ...p.assurances.secure },
        { Icon: RotateCcwIcon, ...p.assurances.cancel },
        { Icon: CreditCardIcon, ...p.assurances.receipts },
      ].map(({ Icon, title, body }) => (
        <li key={title} className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-primary"
          >
            <Icon className="size-5" />
          </span>
          <div className="flex flex-col">
            <p className="text-sm leading-6 font-bold text-ink">{title}</p>
            <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
              {body}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

type PlanCardProps = {
  offer: Offer;
  cycle: "monthly" | "yearly";
  stopping: boolean;
  /** Where its button goes; undefined where it changes the plan in a pop-up instead. */
  checkout: string | undefined;
  onAsk: () => void;
};

function PlanCard({ offer, cycle, stopping, checkout, onAsk }: PlanCardProps) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const p = t.plans;
  const { subscription } = useBilling().billing;
  const name = t.names[offer.key];
  const now = subscription?.plan;
  const mine = now?.key === offer.key;
  const current = mine && now.cycle === cycle;
  const price = cycle === "yearly" ? offer.yearlyCents : offer.monthlyCents;
  const recommended = isRecommended(offer, now);
  // The family's own plan, or the one we recommend to a family without any
  const marked = mine || (!now && recommended);

  const label = checkout
    ? fill(p.choose, { plan: name })
    : current
      ? p.yours
      : mine
        ? cycle === "yearly"
          ? p.toYearly
          : p.toMonthly
        : fill(!now || offer.monthlyCents > now.monthlyCents ? p.upgrade : p.downgrade, {
            plan: name,
          });

  return (
    <li
      className={`relative flex flex-col gap-5 rounded-card bg-surface p-6 lg:p-8 ${RAISED} ${
        marked ? "border-2 border-primary" : "border-2 border-line"
      }`}
    >
      {recommended && (
        <p className="absolute start-6 -top-3.5 inline-flex min-h-7 items-center gap-1.5 rounded-full bg-primary px-3 text-xs leading-5 font-bold text-on-primary lg:start-8">
          <SparklesIcon className="size-3.5 shrink-0" />
          {p.recommended}
        </p>
      )}
      <div className="flex flex-col gap-1">
        <div className="flex min-h-7 flex-wrap items-center gap-2">
          <h2 className="text-2xl leading-8 font-extrabold text-ink">{name}</h2>
          {mine && (
            <span className="rounded-full bg-primary px-3 py-1 text-xs leading-5 font-bold text-on-primary">
              {p.current}
            </span>
          )}
        </div>
        {offer.key !== "custom" && (
          <p className="text-sm leading-6 font-medium text-ink-muted">{p.taglines[offer.key]}</p>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <p className="flex items-baseline gap-1">
          <span className="text-[2.5rem] leading-12 font-extrabold text-ink">
            {formatMoney(locale, price, false)}
          </span>
          <span className="text-sm leading-6 font-medium text-ink-muted">{t.per[cycle]}</span>
        </p>
        <p className="text-sm leading-6 font-medium text-ink-muted">
          {cycle === "monthly"
            ? p.billedMonthly
            : fill(p.yearlyNote, {
                monthly: formatMoney(locale, Math.round(offer.yearlyCents / 12), false),
                saved: formatMoney(locale, yearlySaving(offer, offer.yearlyCents), false),
              })}
        </p>
      </div>
      <ul className="flex flex-1 flex-col gap-3 border-t border-line pt-5">
        {planFeatures(locale, t, offer).map((feature) => (
          <li
            key={feature}
            className="flex items-start gap-2 text-sm leading-6 font-medium text-ink"
          >
            <CheckIcon
              className={`mt-1 size-4 shrink-0 ${checkout ? "text-success" : "text-primary"}`}
            />
            {feature}
          </li>
        ))}
      </ul>
      {checkout ? (
        <Link to={checkout} className={buttonClasses(marked ? "primary" : "secondary", "md", true)}>
          {label}
        </Link>
      ) : (
        <Button
          fullWidth
          variant={
            marked || (now && offer.monthlyCents > now.monthlyCents) ? "primary" : "secondary"
          }
          disabled={current || stopping}
          onClick={onAsk}
        >
          {label}
        </Button>
      )}
    </li>
  );
}
