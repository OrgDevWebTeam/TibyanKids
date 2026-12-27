import { type changesOf } from "@/features/admin/utils/plan-settings";
import { limitOf, planetOf, rateOf } from "@/features/admin/utils/plan-draft";
import {
  type LimitField,
  type Limits,
  type PlanOfferValues,
  type PlanValues,
  type Rate,
} from "@/features/admin/utils/plan-types";
import { type PlanText } from "@/features/admin/utils/subscriptions";
import { fill } from "@/shared/utils/auth-rules";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

const colon = ": ",
  dot = " · ",
  percent = "%";

/** Every change in words, before the password: what it was, and what it will be. */
export function PlanChanges({
  before,
  after,
  changes,
  say,
  rateName,
}: {
  before: PlanValues;
  after: PlanValues;
  changes: ReturnType<typeof changesOf>;
  say: (name: string, value: number) => string;
  /** What a price or a maximum of the custom plan is called. */
  rateName: (name: Rate) => string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.plans;
  const both = ({ en, ar }: PlanText) => [en, ar].filter(Boolean).join(" / ") || t.none;
  const formatPercent = (value: number) => formatNumber(locale, value) + percent;
  const lines = (plan: PlanOfferValues) =>
    plan.items
      .map(
        ({ label, count }) =>
          both(label) + (count === null ? "" : colon + formatNumber(locale, count)),
      )
      .join(locale === "ar" ? "، " : ", ") || t.none;
  const yes = (value: boolean) => (value ? t.yes : t.no);
  const shown = (
    plan: PlanOfferValues,
    field: (typeof changes.edited)[number]["fields"][number],
  ) =>
    field === "items"
      ? lines(plan)
      : field === "monthlyCents"
        ? say(field, plan.monthlyCents)
        : field === "discount"
          ? formatPercent(plan.discount)
          : field === "hidden"
            ? yes(plan.hidden)
            : both(plan[field]);
  const row = (id: string, group: string, label: string, from: string, to: string) => (
    <li key={id}>
      {group + colon + label} <bdi>{from}</bdi> {locale === "ar" ? "←" : "→"} <bdi>{to}</bdi>
    </li>
  );
  const custom = after.custom.name[locale];
  const limit = (value: ReturnType<typeof limitOf>) =>
    typeof value === "boolean"
      ? yes(value)
      : typeof value === "number"
        ? formatNumber(locale, value)
        : t.limits.none;
  const limitName = (field: LimitField) => {
    const planet = planetOf(field);
    return planet
      ? fill(t.limits.planetMinutes, { planet: dict.subscription.custom.planets[planet] })
      : t.limits.fields[field as keyof typeof t.limits.fields];
  };
  const limitRow = (id: string, name: string, field: LimitField, from: Limits, to: Limits) =>
    row(
      `${id}.limits.${field}`,
      name,
      limitName(field),
      limit(limitOf(from, field)),
      limit(limitOf(to, field)),
    );
  return (
    <ul className="space-y-1 [overflow-wrap:anywhere]">
      {changes.added.map((plan) => (
        <li key={"added-" + plan.name.en}>
          {t.added + colon}
          {[both(plan.name), say("monthlyCents", plan.monthlyCents), lines(plan)].join(dot)}
        </li>
      ))}
      {changes.deleted.map((plan) => (
        <li key={"deleted-" + plan.key}>{t.deleted + colon + both(plan.name)}</li>
      ))}
      {changes.edited.flatMap(({ from, to, fields, limits }) => [
        ...fields.map((field) =>
          row(
            `${to.key}.${field}`,
            to.name[locale],
            t.fields[field],
            shown(from, field),
            shown(to, field),
          ),
        ),
        ...limits.map((field) =>
          limitRow(String(to.key), to.name[locale], field, from.limits, to.limits),
        ),
      ])}
      {changes.customName &&
        row(
          "custom.name",
          custom,
          t.fields.name,
          both(before.custom.name),
          both(after.custom.name),
        )}
      {changes.rates.map((name) =>
        row(
          name,
          custom,
          rateName(name),
          say(name, rateOf(before.custom, name)),
          say(name, rateOf(after.custom, name)),
        ),
      )}
      {changes.customHidden &&
        row(
          "custom.hidden",
          custom,
          t.fields.hidden,
          yes(before.custom.hidden),
          yes(after.custom.hidden),
        )}
      {changes.discounts.map((name) =>
        row(
          name,
          t.discounts,
          t.fields[name],
          formatPercent(before.discounts[name]),
          formatPercent(after.discounts[name]),
        ),
      )}
    </ul>
  );
}
