import { SelectField } from "@tibyan/ui";
import { AUDIT_RANGES, type AuditRange, type AuditResult } from "@/features/admin/api/admin-api";
import {
  AUDIT_CATEGORIES,
  AUDIT_RISKS,
  type AuditAction,
  type AuditCategory,
  type AuditRisk,
  auditActions,
} from "@/features/admin/utils/audit-catalog";
import { SearchIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { type Params, RESULTS } from "./audit-params";

/** The filters of the audit log. */
export function Filters({
  params,
  onChange,
  term,
  setTerm,
  custom,
}: {
  params: Params;
  onChange: (next: Partial<Params>) => void;
  term: string;
  setTerm: (v: string) => void;
  custom: boolean;
}) {
  const payment = params.tab === "payments";
  const { dict } = useI18n();
  const t = dict.admin.audit;
  // A chosen event type that is not in the new area or risk would find nothing
  const narrow = (next: Pick<Params, "category" | "risk">) => {
    const { action } = params;
    const kept = action && auditActions({ ...params, ...next }).includes(action);
    onChange({ ...next, action: kept ? action : undefined });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor="audit-search" className="leading-6 font-bold text-ink">
          {t.search}
        </label>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
          <input
            id="audit-search"
            type="search"
            autoComplete="off"
            value={term}
            maxLength={100}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={payment ? t.charge : t.searchHint}
            className="min-h-control w-full rounded-control border-2 border-control bg-surface ps-12 pe-4 text-body leading-6 font-medium text-ink placeholder:text-ink-muted disabled:bg-surface-muted"
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SelectField
          id="audit-range"
          label={t.dateRange}
          value={custom ? "custom" : params.range}
          onChange={(e) =>
            onChange(
              e.target.value === "custom"
                ? { start: "", end: "" }
                : { range: e.target.value as AuditRange, start: undefined, end: undefined },
            )
          }
          options={[
            ...AUDIT_RANGES.map((value) => ({ value, label: t.ranges[value] })),
            { value: "custom", label: t.custom },
          ]}
        />
        {payment ? (
          <>
            <SelectField
              id="payment-kind"
              label={t.kind}
              value={params.kind ?? ""}
              onChange={(e) => onChange({ kind: e.target.value })}
              options={[
                { value: "", label: t.allTypes },
                ...Object.entries(t.kinds).map(([value, label]) => ({ value, label })),
              ]}
            />
            <SelectField
              id="payment-state"
              label={t.state}
              value={params.state ?? ""}
              onChange={(e) => onChange({ state: e.target.value })}
              options={[
                { value: "", label: t.anyResult },
                ...Object.entries(t.states).map(([value, label]) => ({ value, label })),
              ]}
            />
          </>
        ) : (
          <>
            <SelectField
              id="audit-risk"
              label={t.risk}
              value={params.risk ?? ""}
              onChange={(event) =>
                narrow({ risk: (event.target.value || undefined) as AuditRisk | undefined })
              }
              options={[
                { value: "", label: t.allRisks },
                ...AUDIT_RISKS.map((value) => ({ value, label: t.risks[value] })),
              ]}
            />
            <SelectField
              id="audit-category"
              label={t.category}
              value={params.category ?? ""}
              onChange={(event) =>
                narrow({ category: (event.target.value || undefined) as AuditCategory | undefined })
              }
              options={[
                { value: "", label: t.allCategories },
                ...AUDIT_CATEGORIES.map((value) => ({ value, label: t.categories[value] })),
              ]}
            />
            <SelectField
              id="audit-type"
              label={t.eventType}
              value={params.action ?? ""}
              onChange={(event) =>
                onChange({ action: (event.target.value || undefined) as AuditAction | undefined })
              }
              options={[
                { value: "", label: t.allTypes },
                ...auditActions(params).map((value) => ({ value, label: t.actions[value] })),
              ]}
            />
            {params.tab === "all" && (
              <SelectField
                id="audit-role"
                label={t.role}
                value={params.role ?? ""}
                onChange={(e) => onChange({ role: e.target.value })}
                options={[
                  { value: "", label: t.allRoles },
                  ...Object.entries(t.roles).map(([value, label]) => ({ value, label })),
                ]}
              />
            )}
            <SelectField
              id="audit-result"
              label={t.result}
              value={params.result ?? ""}
              onChange={(event) =>
                onChange({ result: (event.target.value || undefined) as AuditResult | undefined })
              }
              options={[
                { value: "", label: t.anyResult },
                ...RESULTS.map((value) => ({ value, label: t.results[value] })),
              ]}
            />
          </>
        )}
      </div>
      {custom && (
        <div className="grid grid-cols-2 gap-4">
          {(["start", "end"] as const).map((k) => (
            <label key={k}>
              {k === "start" ? t.from : t.to}
              <input
                type="date"
                className="block w-full rounded-control border bg-surface p-3"
                value={params[k] ?? ""}
                onChange={(e) => onChange({ [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
