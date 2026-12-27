import type { Dispatch, SetStateAction } from "react";
import { type Action } from "@/features/admin/components/customer-actions";
import { field, type Customer } from "./action-fields";
import { useI18n } from "@/shared/i18n/locale-data";
import { type empty, tool } from "./account-look";

type AccountFiltersProps = {
  staff: boolean;
  search: string;
  update: (values: Partial<typeof empty>) => void;
  role: string;
  roles: Record<string, string>;
  status: string;
  states: { active: string; pending: string; suspended: string; deactivated: string };
  filters: { flag: string; search: string; role: string; status: string; page: number };
};

/** The search and the filters. */
export function AccountFilters({
  staff,
  search,
  update,
  role,
  roles,
  status,
  states,
  filters,
}: AccountFiltersProps) {
  const { dict } = useI18n();
  const { customers: t } = dict.admin;
  const f = dict.admin.flags;
  return (
    <div
      className={
        "grid grid-cols-2 gap-3 text-sm font-bold " +
        (staff
          ? "xl:grid-cols-[3fr_1fr_1fr_1fr]"
          : "xl:grid-cols-[3fr_1fr_1fr] [&>:first-child]:max-xl:col-span-2")
      }
    >
      <label>
        {t.search}
        <input
          type="search"
          autoComplete="off"
          maxLength={100}
          dir="auto"
          className={field}
          placeholder={t.hint}
          value={search}
          onChange={(e) => update({ search: e.target.value })}
        />
      </label>
      {staff && (
        <label>
          {t.role}
          <select className={field} value={role} onChange={(e) => update({ role: e.target.value })}>
            <option value="">{t.all}</option>
            {Object.entries(roles).map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t.status}
        <select
          className={field}
          value={status}
          onChange={(e) => update({ status: e.target.value })}
        >
          <option value="">{t.allStates}</option>
          {Object.entries(states).map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t.flag}
        <select
          className={field}
          value={filters.flag}
          onChange={(e) => update({ flag: e.target.value })}
        >
          <option value="">{f.any}</option>
          <option value="open">{f.open}</option>
          <option value="in_progress">{f.in_progress}</option>
          <option value="none">{f.none}</option>
        </select>
      </label>
    </div>
  );
}

type SelectedBarProps = {
  rows: Customer[];
  select: Dispatch<SetStateAction<string[]>>;
  add: Dispatch<SetStateAction<boolean>>;
  canAll: (kind: "suspend" | "deactivate") => boolean;
  setAction: Dispatch<SetStateAction<Action | undefined>>;
};

/** What can be done with the selected accounts. */
export function SelectedBar({ rows, select, add, canAll, setAction }: SelectedBarProps) {
  const { dict, locale } = useI18n();
  const { customers: t } = dict.admin;
  const n = (v: number) => v.toLocaleString(locale);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-control bg-secondary p-3 text-sm text-on-secondary">
      <strong>
        {t.selected} {n(rows.length)}
      </strong>
      <button className={tool + " me-auto"} onClick={() => select([])}>
        {t.clearSelection}
      </button>
      <button className={tool} onClick={() => add(true)}>
        {t.addFlag}
      </button>
      {(["suspend", "deactivate"] as const).map((kind) => (
        <button
          key={kind}
          className={tool}
          disabled={!canAll(kind)}
          onClick={() => setAction({ kind, rows })}
        >
          {t[kind]}
        </button>
      ))}
      <button className={tool} onClick={() => setAction({ kind: "export", rows })}>
        {t.export}
      </button>
      {!canAll("suspend") && <small>{t.onlyEligible}</small>}
    </div>
  );
}
