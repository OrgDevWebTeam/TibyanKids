import type { Dispatch, SetStateAction } from "react";
import type { AccountType, Totals, AccountFilters } from "@/features/admin/utils/subscriptions";
import type { Dictionary } from "@/shared/i18n/locale-data";
import { field } from "@/features/admin/components/customers/action-fields";
import { SearchIcon } from "@/shared/components/dashboard-icons";
import { plural } from "@/shared/i18n/format";
import { dash, card } from "@/features/admin/components/subscriptions/subscription-look";

type PlanTotalsProps = {
  types: Dictionary["spaceHome"]["mannersWords"];
  nameOf: (name: AccountType) => string;
  totals: Totals | undefined;
  locale: "en" | "ar";
  t: Dictionary["admin"]["subscriptions"];
  paying: { total: number; types: Record<AccountType, number> } | undefined;
  n: (value: number) => string;
};

/** How many families are on each plan. */
export function PlanTotals({ types, nameOf, totals, locale, t, paying, n }: PlanTotalsProps) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {types.map((name) => (
        <div key={name} className={card + " p-4"}>
          <dt className="font-bold">{nameOf(name)}</dt>
          <dd className="text-sm text-ink-muted">
            {totals ? plural(locale, totals.types[name] ?? 0, t.accounts) : dash}
          </dd>
          {paying && name !== "free" && (
            <dd className="text-sm font-bold text-success">
              {t.paying.replace("{count}", n(paying.types[name] ?? 0))}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

type SubscriptionFiltersProps = {
  admin: Dictionary["admin"];
  t: Dictionary["admin"]["subscriptions"];
  search: string;
  write: Dispatch<SetStateAction<string>>;
  page: number;
  open: (next: Partial<AccountFilters>, replace?: boolean) => void;
  type: string;
  types: Dictionary["spaceHome"]["mannersWords"];
  nameOf: (name: AccountType) => string;
};

/** The search and the plan. */
export function SubscriptionFilters({
  admin,
  t,
  search,
  write,
  page,
  open,
  type,
  types,
  nameOf,
}: SubscriptionFiltersProps) {
  return (
    <div className="grid gap-3 text-sm font-bold sm:grid-cols-[4fr_minmax(11rem,1fr)]">
      <label>
        {admin.customers.search}
        <span className="relative block">
          <SearchIcon className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
          <input
            className={field + " !px-10"}
            type="search"
            autoComplete="off"
            maxLength={100}
            dir="auto"
            placeholder={t.search}
            value={search}
            onChange={(e) => {
              write(e.target.value);
              if (page > 1) open({}, true);
            }}
          />
        </span>
      </label>
      <label>
        {t.type}
        <select
          className={field}
          value={type}
          onChange={(e) => open({ type: e.target.value as AccountFilters["type"] })}
        >
          <option value="">{t.all}</option>
          {types.map((name) => (
            <option key={name} value={name}>
              {nameOf(name)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
