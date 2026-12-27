import { useEffect, useId, useState } from "react";
import { Navigate } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { keepDraft, keptDraft } from "@/features/parent/utils/custom-draft";
import { formatDiscount, formatMoney } from "@/shared/utils/money";
import { customPrice, hasPicked, picksOf, planToSearch } from "@/shared/utils/plans";
import { type Cycle, type Picked, type Planet, MINUTES_STEP } from "@/shared/api/subscription-api";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSession } from "@/shared/session/session-store";
import {
  CARD_CLASS,
  Heading,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";
import { PlanetChoice, CustomPrice } from "@/features/parent/components/subscription/custom-parts";
import {
  EXTRAS,
  Group,
  Choice,
  Stepper,
} from "@/features/parent/components/subscription/custom-fields";

// Build your own plan (Figma "Parent Dashboard", section 12, Custom plan): every planet, the time on
// it, the sessions and the extras are picked by themselves, for each child. The price follows each
// choice, worked out from the API's rates. What is paid is always the API's own number.

/** Builds a plan of the family's own. */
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
          <PlanetChoice
            rates={rates}
            picked={picked}
            setMinutes={setMinutes}
            mostMinutes={mostMinutes}
          />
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

        <CustomPrice
          id={id}
          rates={rates}
          price={price}
          picked={picked}
          children={children}
          discount={discount}
          months={months}
          ready={ready}
          to={to}
        />
      </div>
    </>
  );
}
