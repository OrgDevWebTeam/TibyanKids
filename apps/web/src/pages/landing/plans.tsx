import { type CSSProperties, useEffect, useState } from "react";
import { Link } from "react-router";
import { fill } from "@/features/auth/auth-rules";
import { Glint, TickIcon } from "@/features/landing/landing-art";
import { isRecommended, itemText, planFeatures, planToSearch } from "@/features/subscription/plans";
import { type Catalog, getPublicPlans } from "@/features/subscription/subscription-api";
import { formatNumber } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { SectionHead } from "./section-head";

type PublicPlans = Pick<Catalog, "free" | "plans" | "cycles">;
type Billing = "monthly" | "yearly";
/** Every plan is sold in US dollars. */
const SIGN = "$";

/**
 * The plans, as the API sells them: the designer's names, prices and "[CONFIRM]" lines are only
 * examples. A platform admin changes them, so none of them is written here.
 */
export function Plans() {
  const { dict, locale } = useI18n();
  const t = dict.landing.plans;
  const [plans, setPlans] = useState<PublicPlans>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [billing, setBilling] = useState<Billing>("monthly");
  const yearlyDiscount = plans?.cycles.find(({ key }) => key === "yearly")?.discount ?? 0;

  useEffect(() => {
    let current = true;
    void getPublicPlans().then((result) => {
      if (!current) return;
      if (result.ok) setPlans(result.data);
      setFailed(!result.ok);
    });
    return () => {
      current = false;
    };
  }, [attempt]);

  return (
    <section id="lp-plans" className="lp-sec" aria-labelledby="lp-plans-title">
      <div className="lp-wrap">
        <SectionHead
          id="lp-plans-title"
          icon={<Glint />}
          eyebrow={t.eyebrow}
          title={t.title}
          sub={t.sub}
        />
        {plans ? (
          <>
            <fieldset className="lp-billing">
              <legend className="sr-only">{t.billing}</legend>
              {(["monthly", "yearly"] as const).map((item) => (
                <label key={item} className="lp-bill">
                  <input
                    type="radio"
                    name="lp-billing"
                    checked={billing === item}
                    onChange={() => setBilling(item)}
                    className="sr-only"
                  />
                  {t[item]}
                  {item === "yearly" && yearlyDiscount > 0 && (
                    <span className="lp-save">
                      {fill(t.save, { n: formatNumber(locale, yearlyDiscount) })}
                    </span>
                  )}
                </label>
              ))}
            </fieldset>
            <Cards plans={plans} billing={billing} />
            <p className="lp-plans-note">{t.note}</p>
          </>
        ) : failed ? (
          <div className="lp-plans-failed" role="alert">
            <p>{t.failed}</p>
            <button
              type="button"
              className="lp-btn lp-btn-secondary"
              onClick={() => {
                setFailed(false);
                setAttempt(attempt + 1);
              }}
            >
              {t.retry}
            </button>
          </div>
        ) : (
          <p className="lp-plans-loading" role="status">
            {t.loading}
          </p>
        )}
      </div>
    </section>
  );
}

function Cards({ plans, billing }: { plans: PublicPlans; billing: Billing }) {
  const { dict, locale } = useI18n();
  const t = dict.landing.plans;
  const words = dict.subscription;
  // "$12": the sign first in both languages, as in the design, and never split from the number
  const amount = (cents: number) =>
    formatNumber(locale, cents / 100, { minimumFractionDigits: cents % 100 === 0 ? 0 : 2 });
  const money = (cents: number) => `\u2066${SIGN}${amount(cents)}\u2069`;
  const yearly = billing === "yearly";
  const signUp = `/${locale}/sign-up`;
  // A plan's own discount, as on the Subscription page: the price without it, and how much is off
  const discountOf = (plan: Catalog["plans"][number]) => {
    const full = yearly ? plan.fullYearlyCents : plan.fullMonthlyCents;
    return plan.discount && full ? { full: money(full), discount: plan.discount } : {};
  };
  const { free } = plans;
  const count = plans.plans.length + (free ? 1 : 0);

  return (
    <ul
      className="lp-plans"
      // Up to four in a row on a wide screen; five or six fill rows of three
      style={{ "--columns": count === 5 || count === 6 ? 3 : Math.min(count, 4) } as CSSProperties}
    >
      {free && (
        <PlanCard
          name={free.name[locale]}
          amount={amount(0)}
          per={t.perMonth}
          billed={t.billedFree}
          lines={free.items.map((item) => itemText(locale, words, item))}
          button={t.startFree}
          to={signUp}
        />
      )}
      {plans.plans.map((plan) => {
        const name = plan.name?.[locale] ?? plan.key;
        return (
          <PlanCard
            key={plan.key}
            name={name}
            amount={amount(yearly ? plan.yearlyCents : plan.monthlyCents)}
            {...discountOf(plan)}
            per={yearly ? t.perYear : t.perMonth}
            billed={yearly ? t.billedYearly : t.billedMonthly}
            yearly={yearly}
            equal={
              plan.yearlyCents < plan.monthlyCents * 12
                ? fill(t.equal, {
                    m: money(Math.round(plan.yearlyCents / 12)),
                    s: money(plan.monthlyCents * 12 - plan.yearlyCents),
                  })
                : undefined
            }
            lines={planFeatures(locale, words, plan)}
            button={fill(t.choose, { plan: name })}
            // The plan goes along, so its checkout opens once the parent has an account
            to={`${signUp}?${planToSearch({ key: plan.key, cycle: billing })}`}
            recommended={isRecommended(plan)}
          />
        );
      })}
    </ul>
  );
}

type CardProps = {
  name: string;
  amount: string;
  /** The price without the plan's discount, crossed out, and the percent that is off. */
  full?: string;
  discount?: number;
  per: string;
  billed: string;
  /** What a year comes to in a month, and what it saves: shown by the year only. */
  equal?: string | undefined;
  yearly?: boolean;
  lines: string[];
  button: string;
  to: string;
  recommended?: boolean;
};

function PlanCard(props: CardProps) {
  const { name, amount, full, discount, per, billed, equal, yearly, lines, recommended } = props;
  const { dict, locale } = useI18n();
  return (
    <li className="lp-plan" data-recommended={recommended ? "" : undefined}>
      <div className="lp-plan-head">
        <h3>{name}</h3>
        {recommended && <span>{dict.landing.plans.recommended}</span>}
      </div>
      <p className="lp-price">
        {full && discount && (
          <span className="lp-price-was">
            <s>
              <span className="sr-only">{dict.subscription.plans.before} </span>
              {full}
            </s>
            <span className="lp-save">
              {fill(dict.landing.plans.save, { n: formatNumber(locale, discount) })}
            </span>
          </span>
        )}
        <span className="lp-price-amount" dir="ltr">
          <span>{SIGN}</span>
          {amount}
        </span>
        <span className="lp-price-per">{per}</span>
      </p>
      <p className="lp-billed">
        {billed}
        {equal && <span aria-hidden={yearly ? undefined : true}>{equal}</span>}
      </p>
      <ul className="lp-features">
        {lines.map((line) => (
          <li key={line}>
            <TickIcon />
            <span>{line}</span>
          </li>
        ))}
      </ul>
      <Link className={recommended ? "lp-btn" : "lp-btn lp-btn-secondary"} to={props.to}>
        {props.button}
      </Link>
    </li>
  );
}
