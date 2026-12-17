import { AlertBanner, Button, buttonClasses } from "@tibyan/ui";
import { useId, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { fill } from "@/features/auth/auth-rules";
import { CheckIcon } from "@/features/dashboard/dashboard-icons";
import { formatMoney } from "@/features/subscription/money";
import {
  count,
  planFeatures,
  planFromSearch,
  planLabel,
  planToSearch,
  yearlySaving,
} from "@/features/subscription/plans";
import { type Catalog, type Subscription } from "@/features/subscription/subscription-api";
import { useI18n } from "@/i18n/locale-data";
import { CARD, RAISED } from "../parent-settings";
import { ChangeDialog } from "./change-dialog";
import { Heading, TEXT_LINK, useBilling, useSubscriptionHome } from "./parts";

// The three plans side by side, monthly or yearly, and the way to a custom one. A family with a plan
// sees what changes in a pop-up (Figma "Parent Dashboard", section 12A, "Change your plan"). One
// without a plan, or whose plan has to be paid first, picks a card and goes on to the checkout
// (section 12B, "Choose a plan").

type Offer = Catalog["plans"][number];

/** A plan that can change in place. The others are paid now, so they go to the checkout. */
const changesHere = (subscription: Subscription | null) =>
  subscription?.status === "active" || subscription?.status === "trialing";

export function Component() {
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
  // Cancelled, or about to pause: it goes on first, then it can change
  const stopping = subscription?.status === "cancelled" || Boolean(subscription?.pausesAt);
  const choosing = !stopping && !changesHere(subscription);
  const [picked, setPicked] = useState(
    catalog.plans.find((offer) => offer.key === subscription?.plan.key)?.key ?? "family",
  );
  const pickedOffer = choosing ? catalog.plans.find((offer) => offer.key === picked) : undefined;

  return (
    <>
      <Heading
        title={choosing ? p.chooseTitle : p.title}
        intro={choosing ? p.chooseIntro : p.intro}
        back={{ to: home, label: t.back }}
      />
      {stopping && <AlertBanner tone="info">{p.resumeFirst}</AlertBanner>}
      <fieldset className={choosing ? "" : "self-center"}>
        <legend className="sr-only">{p.cycleLabel}</legend>
        <div
          className={
            choosing
              ? "flex flex-wrap items-center gap-2"
              : "inline-flex gap-1 rounded-full bg-raised p-1.5"
          }
        >
          {(["monthly", "yearly"] as const).map((item) => (
            <label
              key={item}
              className={`flex cursor-pointer items-center gap-2 rounded-full font-bold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${
                choosing
                  ? "min-h-14 border border-control bg-surface px-4 text-sm leading-5 text-ink has-[:checked]:border-primary has-[:checked]:bg-secondary has-[:checked]:text-on-secondary has-[:checked]:shadow-[inset_0_0_0_1px_var(--tibyan-primary)]"
                  : "min-h-12 px-5 leading-6 text-ink-muted has-[:checked]:bg-surface has-[:checked]:text-link has-[:checked]:shadow-[0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]"
              }`}
            >
              <input
                type="radio"
                name={`${id}-cycle`}
                checked={cycle === item}
                onChange={() => setCycle(item)}
                className="sr-only"
              />
              {p[item]}
              {item === "yearly" && yearly && !choosing && (
                <span className="rounded-full bg-primary px-2.5 py-0.5 text-caption text-on-primary">
                  {fill(p.save, { percent: count(locale, yearly.discount) })}
                </span>
              )}
            </label>
          ))}
          {choosing && yearly && (
            <span className="rounded-lg bg-success-tint px-2 py-1 text-xs leading-5 font-bold text-success">
              {fill(p.save, { percent: count(locale, yearly.discount) })}
            </span>
          )}
        </div>
      </fieldset>
      <ul aria-label={p.list} className="grid gap-6 xl:grid-cols-3">
        {catalog.plans.map((offer) => (
          <PlanCard
            key={offer.key}
            offer={offer}
            cycle={cycle}
            stopping={stopping}
            picked={choosing ? offer.key === picked : undefined}
            onAsk={() => (choosing ? setPicked(offer.key) : setAsking({ key: offer.key, cycle }))}
          />
        ))}
      </ul>
      {pickedOffer && (
        <section
          aria-labelledby={`${id}-picked`}
          className={`flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between ${CARD} ${RAISED}`}
        >
          <div role="status" className="flex flex-col gap-1">
            <h2 id={`${id}-picked`} className="text-lg leading-6 font-bold text-ink rtl:leading-7">
              {planLabel(t, { key: pickedOffer.key, cycle })}
            </h2>
            <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
              {cycle === "yearly"
                ? fill(p.pickedYearly, {
                    amount: formatMoney(locale, pickedOffer.yearlyCents),
                    saved: formatMoney(
                      locale,
                      yearlySaving(pickedOffer, pickedOffer.yearlyCents),
                      false,
                    ),
                  })
                : fill(p.pickedMonthly, { amount: formatMoney(locale, pickedOffer.monthlyCents) })}
            </p>
          </div>
          <Link
            to={`${home}/review?${planToSearch({ key: pickedOffer.key, cycle })}`}
            className={`${buttonClasses()} shrink-0 sm:min-w-50`}
          >
            {p.continue}
          </Link>
        </section>
      )}
      <section
        aria-labelledby={`${id}-custom`}
        className={`flex flex-col gap-4 rounded-card border border-line bg-surface p-6 ${
          choosing ? "items-start" : "sm:flex-row sm:items-center sm:justify-between"
        }`}
      >
        <div className="flex flex-col gap-1">
          <h2 id={`${id}-custom`} className="text-lg leading-6 font-bold text-ink rtl:leading-7">
            {p.customTitle}
          </h2>
          <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{p.customBody}</p>
        </div>
        <Link
          to={`${home}/custom`}
          className={
            choosing
              ? `inline-flex items-center underline ${TEXT_LINK}`
              : `${buttonClasses("secondary")} shrink-0`
          }
        >
          {p.customOpen}
        </Link>
      </section>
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

type PlanCardProps = {
  offer: Offer;
  cycle: "monthly" | "yearly";
  stopping: boolean;
  /** Whether this is the chosen card; undefined where a card changes the plan instead. */
  picked: boolean | undefined;
  onAsk: () => void;
};

function PlanCard({ offer, cycle, stopping, picked, onAsk }: PlanCardProps) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const p = t.plans;
  const { subscription } = useBilling().billing;
  const name = t.names[offer.key];
  const now = subscription?.plan;
  const mine = now?.key === offer.key;
  const current = mine && now.cycle === cycle;
  const choosing = picked !== undefined;
  const marked = picked ?? mine;
  const price = cycle === "yearly" ? offer.yearlyCents : offer.monthlyCents;

  const label = current
    ? p.yours
    : !now || choosing
      ? fill(p.choose, { plan: name })
      : mine
        ? cycle === "yearly"
          ? p.toYearly
          : p.toMonthly
        : fill(offer.monthlyCents > now.monthlyCents ? p.upgrade : p.downgrade, { plan: name });

  return (
    <li
      className={`flex flex-col gap-4 rounded-card bg-surface p-6 ${
        marked ? "border-2 border-primary" : "border border-line"
      }`}
    >
      <div className="flex min-h-7 flex-wrap items-center gap-2">
        <h2 className="text-xl leading-7 font-extrabold text-ink">{name}</h2>
        {marked && (
          <span
            className={`rounded-full px-3 py-1 text-xs leading-5 font-bold ${
              choosing ? "bg-secondary text-on-secondary" : "bg-primary text-on-primary"
            }`}
          >
            {choosing ? p.selected : p.current}
          </span>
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
      <ul className="flex flex-1 flex-col gap-2">
        {planFeatures(locale, t, offer).map((feature) => (
          <li
            key={feature}
            className="flex items-start gap-2 text-sm leading-6 font-medium text-ink"
          >
            <CheckIcon
              className={`mt-1 size-4 shrink-0 ${choosing ? "text-success" : "text-primary"}`}
            />
            {feature}
          </li>
        ))}
      </ul>
      {choosing ? (
        // One element in both states, so the keyboard stays on it
        <button
          type="button"
          aria-disabled={picked || undefined}
          onClick={picked ? undefined : onAsk}
          className={
            picked
              ? "min-h-control w-full cursor-default rounded-button bg-action-disabled px-6 leading-button font-bold text-action-disabled-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
              : buttonClasses("secondary", "md", true)
          }
        >
          {picked ? p.selected : label}
        </button>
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
