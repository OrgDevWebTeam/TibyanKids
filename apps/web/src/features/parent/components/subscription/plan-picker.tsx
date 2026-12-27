import { AlertBanner, Button, buttonClasses } from "@tibyan/ui";
import { useId, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import {
  AwardIcon,
  CreditCardIcon,
  LockIcon,
  RotateCcwIcon,
} from "@/shared/components/dashboard-icons";
import { formatMoney } from "@/shared/utils/money";
import {
  changesHere,
  count,
  customFrom,
  includedIn,
  isRecommended,
  isStopping,
  itemText,
  planFeatures,
  planFromSearch,
  planName,
  planToSearch,
  yearlySaving,
} from "@/shared/utils/plans";
import { type Catalog } from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { ChangeDialog } from "./change-dialog";
import { Card, CustomCard, FREE_ICON, PLAN_ICONS, columnsFor } from "./plan-card";
import { useBilling, useSubscriptionHome } from "./parts";

// Free and the plans that are sold as cards, monthly or yearly, and the way to a custom one under
// them. A family with a plan sees what changes in a pop-up (Figma "Parent Dashboard", section 12A,
// "Change your plan"). One without a plan, or whose plan has to be paid first, goes from a plan's
// button straight to the checkout (Mohammad, 19/12). Without a plan this is the Subscription page
// itself, as Mohammad asked (19/12), with one plan recommended.

type Offer = Catalog["plans"][number];

/** The plans a family can choose. */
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
  const showCustom = !catalog.custom.hidden || subscription?.plan.key === "custom";
  const cards = catalog.plans.length + (catalog.free ? 1 : 0);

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
              {item === "yearly" && yearly && yearly.discount > 0 && (
                <span className="rounded-full bg-primary px-2.5 py-0.5 text-caption text-on-primary">
                  {fill(p.save, { percent: count(locale, yearly.discount) })}
                </span>
              )}
            </label>
          ))}
        </div>
      </fieldset>
      <ul
        aria-label={p.list}
        style={{ "--columns": columnsFor(cards) } as CSSProperties}
        className="grid gap-x-5 gap-y-9 pt-3 sm:grid-cols-2 xl:grid-cols-[repeat(var(--columns),minmax(0,1fr))] sm:max-xl:[&>li:last-child:nth-child(odd)]:col-span-2"
      >
        <FreePlan stopping={stopping} />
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
      {showCustom && <CustomPlan />}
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

/** What a family has without a plan. Going back to it is cancelling. */
function FreePlan({ stopping }: { stopping: boolean }) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const p = t.plans;
  const { billing, catalog } = useBilling();
  const home = useSubscriptionHome();
  const { free } = catalog;
  if (!free) return null;
  const mine = !billing.subscription;
  // Cancelled already, or given by Tibyan until a last day
  const endsAnyway = stopping || billing.subscription?.status === "granted";
  const name = free.name[locale];
  const move = fill(p.downgrade, { plan: name });
  return (
    <Card
      Icon={FREE_ICON}
      name={name}
      tagline={free.tagline[locale]}
      mine={mine}
      // Without a plan, the one we recommend stands out instead
      marked={false}
      price={formatMoney(locale, 0, false)}
      per={t.per.monthly}
      note={p.freeNote}
      lines={free.items.map((item) => itemText(locale, t, item))}
    >
      {mine || endsAnyway ? (
        <Button fullWidth variant="secondary" disabled>
          {mine ? p.yours : move}
        </Button>
      ) : (
        <Link to={`${home}/cancel`} className={buttonClasses("secondary", "md", true)}>
          {move}
        </Link>
      )}
    </Card>
  );
}

/** The plan a family builds itself: what it picks, the lowest price, and the way there. */
function CustomPlan() {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const p = t.plans;
  const { billing, catalog } = useBilling();
  const home = useSubscriptionHome();
  const now = billing.subscription?.plan;
  const mine = now?.key === "custom" ? now : undefined;

  return (
    <CustomCard
      title={p.customTitle}
      tag={mine && p.current}
      marked={Boolean(mine)}
      lines={mine && includedIn(locale, t, mine)}
      from={!mine}
      price={formatMoney(locale, mine ? mine.priceCents : customFrom(catalog.custom), false)}
      per={t.per[mine ? mine.cycle : "monthly"]}
    >
      <Link to={`${home}/custom`} className={buttonClasses("secondary")}>
        {mine ? p.customEdit : p.customOpen}
      </Link>
    </CustomCard>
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

/** One plan with its button. */
function PlanCard({ offer, cycle, stopping, checkout, onAsk }: PlanCardProps) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const p = t.plans;
  const { subscription } = useBilling().billing;
  const name = planName(locale, t, offer);
  const tagline = offer.tagline?.[locale] ?? (p.taglines as Record<string, string>)[offer.key];
  const now = subscription?.plan;
  const mine = now?.key === offer.key;
  const current = mine && now.cycle === cycle;
  const price = cycle === "yearly" ? offer.yearlyCents : offer.monthlyCents;
  const full = cycle === "yearly" ? offer.fullYearlyCents : offer.fullMonthlyCents;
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
    <Card
      Icon={PLAN_ICONS[offer.key] ?? AwardIcon}
      name={name}
      tagline={tagline}
      mine={mine}
      marked={marked}
      recommended={recommended}
      price={formatMoney(locale, price, false)}
      {...(full && offer.discount
        ? { full: formatMoney(locale, full, false), discount: offer.discount }
        : {})}
      per={t.per[cycle]}
      note={
        cycle === "monthly"
          ? p.billedMonthly
          : yearlySaving(offer, offer.yearlyCents) > 0 &&
            fill(p.yearlyNote, {
              monthly: formatMoney(locale, Math.round(offer.yearlyCents / 12), false),
              saved: formatMoney(locale, yearlySaving(offer, offer.yearlyCents), false),
            })
      }
      lines={planFeatures(locale, t, offer)}
    >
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
    </Card>
  );
}
