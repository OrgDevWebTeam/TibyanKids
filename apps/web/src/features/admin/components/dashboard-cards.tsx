import type { Dispatch, SetStateAction } from "react";
import { Skeleton, StatusBadge } from "@tibyan/ui";
import { useI18n } from "@/shared/i18n/locale-data";
import { Link } from "react-router";
import type { AuditResult } from "@/features/admin/api/admin-api";
import { aboutAction } from "@/features/admin/utils/audit-catalog";
import { FOCUS_RING } from "@/shared/components/frame-look";

const ROLES = [
  ["child", "children"],
  ["parent", "parents"],
  ["teacher", "teachers"],
  ["content_admin", "authors"],
  ["reviewer", "reviewers"],
  ["platform_admin", "admins"],
] as const;

type HealthHeaderProps = {
  data: Overview | null | undefined;
  online: boolean;
  days: "1" | "30" | "7" | "90";
  choose: Dispatch<SetStateAction<"1" | "30" | "7" | "90">>;
};

/** The title, and the days shown. */
export function HealthHeader({ data, online, days, choose }: HealthHeaderProps) {
  const { dict, locale } = useI18n();
  const { audit, overview: t, pages } = dict.admin;
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[2rem] leading-10 font-bold">{pages.dashboard}</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {data
            ? new Date(data.asOf).toLocaleDateString(locale, {
                timeZone: data.timeZone,
                weekday: "long",
                day: "numeric",
                month: "long",
              })
            : dash}
          {online && dot + t.health}
        </p>
      </div>
      <label className="grid w-full gap-2 text-sm font-bold sm:w-64">
        {t.period}
        <select
          className="rounded-control border border-ink-muted bg-surface p-3 font-medium text-ink"
          value={days}
          onChange={(e) => choose(e.target.value as Period)}
        >
          {periods.map((p) => (
            <option value={p} key={p}>
              {audit.ranges[p]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

type ActivityCardProps = {
  days: "1" | "30" | "7" | "90";
  active: { total: number; roles: { role: ActiveRole; total: number }[] } | undefined;
  loading: boolean;
  activeOf: (role: ActiveRole) => number | undefined;
  data: Overview | null | undefined;
};

/** Who used the platform, by role. */
export function ActivityCard({ days, active, loading, activeOf, data }: ActivityCardProps) {
  const { dict, locale } = useI18n();
  const { audit, overview: t } = dict.admin;
  const n = (value?: number) => value?.toLocaleString(locale) ?? dash;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className={panel}>
        <h2 className={heading}>{t.activity}</h2>
        <p className="my-3 text-sm text-ink-muted">
          {audit.ranges[days] + dot + t.total + " " + n(active?.total)}
        </p>
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <>
            {ROLES.map(([role, label]) => (
              <div key={role} className="flex items-center gap-4 py-1 text-sm">
                <span className="w-32 font-medium">{t[label]}</span>
                <span
                  aria-hidden
                  className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted"
                >
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{
                      width: `${((activeOf(role) ?? 0) / Math.max(1, active?.total ?? 0)) * 100}%`,
                    }}
                  />
                </span>
                <span className="min-w-6 text-end font-bold tabular-nums">{n(activeOf(role))}</span>
              </div>
            ))}
            <p className="mt-3 text-xs text-ink-muted">{t.activeHelp}</p>
          </>
        )}
      </section>
      <Events risk data={data} days={days} />
    </div>
  );
}

type EventRow = { action: string | null; result: AuditResult; at: string; by?: string | null };

export type ActiveRole =
  "child" | "parent" | "teacher" | "content_admin" | "reviewer" | "platform_admin";

export type Overview = {
  activeUsers: { total: number; roles: { role: ActiveRole; total: number }[] };
  supportFlags: number;
  supportFlagsNow: number;
  asOf: string;
  timeZone: string;
  // `now` counts those from any date, the rest only the chosen period
  needAttention: { total: number; pending: number; suspended: number; now: number };
  reports: { open: number; now: number; new: number; newBefore: number };
  highRisk: { new: number; newBefore: number; recent: EventRow[] };
  recentAudit: EventRow[];
};

export const periods = ["1", "7", "30", "90"] as const;

export type Period = (typeof periods)[number];

export const panel = "min-w-0 rounded-card border border-line bg-surface p-5";

export const heading = "text-lg font-bold";

export const dash = "—";

export const dot = " · ";

/** The latest events of the audit log. */
export function Events({
  data,
  days,
  risk = false,
}: {
  data: Overview | null | undefined;
  days: Period;
  risk?: boolean;
}) {
  const { dict, locale } = useI18n();
  const { overview: t, audit } = dict.admin;
  const events = risk ? data?.highRisk.recent.slice(0, 3) : data?.recentAudit;
  const tones = { success: "success", denied: "danger", failure: "warning" } as const;
  return (
    <section className={panel}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className={heading}>{risk ? t.recent : t.events}</h2>
        <Link className={link} to={"audit?range=" + days + (risk ? "&risk=high" : "")}>
          {risk ? audit.title : t.all}
        </Link>
      </div>
      {data === undefined ? (
        <Skeleton className="h-36 w-full" />
      ) : !events?.length ? (
        <p className="py-5 text-center text-ink-muted">{data ? t.empty : dash}</p>
      ) : (
        <ul className={risk ? "space-y-3" : "divide-y divide-line"}>
          {events.map(({ action, result, at, by }, index) => {
            const category = aboutAction(action ?? "")?.category ?? "platform";
            const summary =
              action && Object.hasOwn(audit.actions, action)
                ? audit.actions[action as keyof typeof audit.actions]
                : t.unknown;
            return (
              <li
                key={index}
                className={
                  "flex flex-wrap items-center gap-2 py-3 text-sm " +
                  (risk ? "rounded-control bg-background px-3" : "")
                }
              >
                <span className="rounded-control bg-secondary px-2 py-1 text-xs font-bold text-on-secondary">
                  {audit.categories[category]}
                </span>
                <div className="min-w-28 flex-1 [overflow-wrap:anywhere]">
                  <strong>{summary}</strong>
                  {by && (
                    <p className="text-xs text-ink-muted">
                      {t.by} <bdi>{by}</bdi>
                    </p>
                  )}
                </div>
                <StatusBadge tone={tones[result]}>{audit.results[result]}</StatusBadge>
                <time className="text-xs text-ink-muted" dateTime={at}>
                  {new Date(at).toLocaleString(locale, {
                    timeZone: data?.timeZone,
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export const link = "text-sm font-bold text-primary underline " + FOCUS_RING;
