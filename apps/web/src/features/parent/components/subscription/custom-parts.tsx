import {
  type CustomRates,
  type PlanText,
  type Picked,
  type Planet,
  MINUTES_STEP,
  PLANETS,
} from "@/shared/api/subscription-api";
import { Button, buttonClasses } from "@tibyan/ui";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import {
  BookOpenIcon,
  GraduationCapIcon,
  HeartIcon,
  PlayIcon,
  SparklesIcon,
} from "@/shared/components/dashboard-icons";
import { formatDiscount, formatMoney } from "@/shared/utils/money";
import { FIRST_MINUTES } from "@/shared/utils/plans";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { CARD_CLASS } from "@/features/parent/components/subscription/parts";
import { EXTRAS, Group, Choice, Stepper } from "./custom-fields";

const PLANET_ICONS: Record<Planet, typeof BookOpenIcon> = {
  quran: BookOpenIcon,
  arabic: GraduationCapIcon,
  faith: HeartIcon,
  character: SparklesIcon,
  story: PlayIcon,
};

type PlanetChoiceProps = {
  rates: CustomRates & { name?: PlanText; hidden?: boolean };
  picked: Picked;
  setMinutes: (planet: Planet, minutes: number | undefined) => void;
  mostMinutes: number;
};

/** The planets, each with its daily minutes. */
export function PlanetChoice({ rates, picked, setMinutes, mostMinutes }: PlanetChoiceProps) {
  const { dict, locale } = useI18n();
  const words = dict.subscription;
  const t = words.custom;
  const money = (cents: number) => formatMoney(locale, cents, false);
  return (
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
  );
}

type CustomPriceProps = {
  id: string;
  rates: CustomRates & { name?: PlanText; hidden?: boolean };
  price: {
    planets: {
      planet: "quran" | "arabic" | "faith" | "character" | "story";
      minutes: number;
      cents: number;
    }[];
    oneToOne: number;
    groupSessions: number;
    teacherReview: number;
    levelUp: number;
    oneChild: number;
    subtotal: number;
    saved: number;
    total: number;
    billed: number;
  };
  picked: Picked;
  children: number;
  discount: number;
  months: number;
  ready: boolean;
  to: string;
};

/** The price, line by line. */
export function CustomPrice({
  id,
  rates,
  price,
  picked,
  children,
  discount,
  months,
  ready,
  to,
}: CustomPriceProps) {
  const { dict, locale } = useI18n();
  const words = dict.subscription;
  const t = words.custom;
  return (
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
          <span className="text-sm leading-6 font-medium text-ink-muted">{words.per.monthly}</span>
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
  );
}

type PriceRowProps = { amount: string; className?: string; children: ReactNode };

/** One line of the price. */
function PriceRow({ amount, className = "", children }: PriceRowProps) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${className}`}>
      <dt>{children}</dt>
      <dd className={`shrink-0 font-bold ${className ? "" : "text-ink"}`}>{amount}</dd>
    </div>
  );
}
