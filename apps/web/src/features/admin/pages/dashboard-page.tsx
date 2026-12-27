import { useEffect, useState } from "react";
import { Link } from "react-router";
import { AlertBanner, Skeleton, StatusBadge } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import type { AuditResult } from "@/features/admin/api/admin-api";
import { aboutAction } from "@/features/admin/utils/audit-catalog";
import {
  UsersIcon,
  CircleHelpIcon,
  TriangleAlertIcon,
  ShieldCheckIcon,
  ListChecksIcon,
  SettingsIcon,
  UserIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";
import { useSession } from "@/shared/session/session-store";

type EventRow = { action: string | null; result: AuditResult; at: string; by?: string | null };
type ActiveRole = "child" | "parent" | "teacher" | "content_admin" | "reviewer" | "platform_admin";
type Overview = {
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
const periods = ["1", "7", "30", "90"] as const;
type Period = (typeof periods)[number];
const panel = "min-w-0 rounded-card border border-line bg-surface p-5";
const heading = "text-lg font-bold";
const link = "text-sm font-bold text-primary underline " + FOCUS_RING;
const dash = "—";
const dot = " · ";
const ROLES = [
  ["child", "children"],
  ["parent", "parents"],
  ["teacher", "teachers"],
  ["content_admin", "authors"],
  ["reviewer", "reviewers"],
  ["platform_admin", "admins"],
] as const;
const shortcuts = [
  ["customers", UsersIcon, "users/customers"],
  ["staff", ShieldCheckIcon, "users/staff"],
  ["supportFlags", CircleHelpIcon, "support-flags"],
  ["audit", ListChecksIcon, "audit"],
  ["reported", TriangleAlertIcon, "reports"],
  ["settings", SettingsIcon, "settings"],
] as const;

function Shortcuts() {
  const t = useI18n().dict.admin;
  return (
    <section className={panel}>
      <h2 className={heading}>{t.overview.shortcuts}</h2>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-2">
        {shortcuts.map(([key, Icon, path]) => {
          const body = (
            <>
              <Icon className="size-5 text-primary" />
              <span>{t.pages[key]}</span>
            </>
          );
          const style =
            "flex flex-col items-start gap-2 rounded-control bg-background p-3 text-start text-sm font-bold";
          return path ? (
            <Link key={key} to={path} className={style + " hover:bg-secondary " + FOCUS_RING}>
              {body}
            </Link>
          ) : (
            <button
              key={key}
              disabled
              title={t.unavailable}
              className={style + " cursor-not-allowed text-ink-muted"}
            >
              {body}
              <small>{t.unavailable}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Events({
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

export function Component() {
  const { dict, locale } = useI18n();
  const { audit, overview: t, pages } = dict.admin;
  const session = useSession();
  const token =
    session.status === "signed-in" &&
    session.account.roles.includes("platform_admin") &&
    !session.childLogin
      ? session.token
      : "";
  const [days, choose] = useState<Period>("7");
  const [revision, retry] = useState(0);
  const [online, setOnline] = useState(false);
  const [response, setResponse] = useState<{
    token: string;
    days: string;
    revision: number;
    data: Overview | null;
  }>();
  useEffect(() => {
    let live = true;
    if (!token) return;
    void apiRequest<Overview>("/api/v1/admin/dashboard?view=overview&days=" + days, { token }).then(
      (r) => {
        if (live) setResponse({ token, days, revision, data: r.ok ? r.data : null });
      },
    );
    return () => {
      live = false;
    };
  }, [token, days, revision]);
  useEffect(() => {
    let live = true;
    void apiRequest<{ status: string }>("/api/v1/health", {}).then((r) => {
      if (live) setOnline(r.ok && r.data.status === "ok");
    });
    return () => {
      live = false;
    };
  }, [revision]);
  const data =
    response?.token === token && response.days === days && response.revision === revision
      ? response.data
      : undefined;
  const loading = data === undefined;
  const n = (value?: number) => value?.toLocaleString(locale) ?? dash;
  const change = (current: number, before: number, label: string) =>
    before === 0
      ? null
      : new Intl.NumberFormat(locale, {
          style: "percent",
          maximumFractionDigits: 1,
          signDisplay: "exceptZero",
        }).format((current - before) / before) +
        " " +
        label;
  const reports = data?.reports,
    risk = data?.highRisk,
    attention = data?.needAttention,
    active = data?.activeUsers;
  const activeOf = (role: ActiveRole) => active?.roles.find((row) => row.role === role)?.total;
  const cards = [
    [
      t.attention,
      UserIcon,
      attention?.total,
      attention
        ? [
            t.pending + " " + n(attention.pending),
            t.suspended + " " + n(attention.suspended),
            t.now + " " + n(attention.now),
          ].join(dot)
        : null,
    ],
    [
      t.flags,
      CircleHelpIcon,
      data?.supportFlags,
      data ? [t.now + " " + n(data.supportFlagsNow), dict.admin.flags.counts].join(dot) : null,
    ],
    [
      t.reports,
      TriangleAlertIcon,
      reports?.open,
      reports
        ? [
            t.newReports + " " + n(reports.new),
            change(reports.new, reports.newBefore, t.previous),
            t.now + " " + n(reports.now),
          ]
            .filter(Boolean)
            .join(dot)
        : null,
    ],
    [
      t.risk,
      ShieldCheckIcon,
      risk?.new,
      risk ? change(risk.new, risk.newBefore, t.previous) : null,
    ],
  ] as const;
  return (
    <>
      <PageTitle title={pages.dashboard} />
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
      {data === null && (
        <AlertBanner tone="danger">
          <strong>{t.error}</strong>
          <p>{t.retryHelp}</p>
          <button className={link} onClick={() => retry((v) => v + 1)}>
            {audit.retry}
          </button>
        </AlertBanner>
      )}
      <div aria-busy={loading} className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map(([title, Icon, value, helper]) => (
          <section className={panel + " flex flex-col gap-3"} key={title}>
            <div className="flex items-center justify-between gap-1">
              <h2 className="text-sm font-medium text-ink-muted">{title}</h2>
              <span className="rounded-control bg-secondary p-2 text-primary">
                <Icon className="size-5" />
              </span>
            </div>
            {loading ? (
              <Skeleton className="h-16 w-full" />
            ) : (
              <>
                <strong className="text-3xl">{n(value)}</strong>
                <p className="text-xs text-ink-muted">{helper ?? dash}</p>
              </>
            )}
          </section>
        ))}
      </div>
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
                  <span className="min-w-6 text-end font-bold tabular-nums">
                    {n(activeOf(role))}
                  </span>
                </div>
              ))}
              <p className="mt-3 text-xs text-ink-muted">{t.activeHelp}</p>
            </>
          )}
        </section>
        <Events risk data={data} days={days} />
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Events data={data} days={days} />
        <Shortcuts />
      </div>
    </>
  );
}
