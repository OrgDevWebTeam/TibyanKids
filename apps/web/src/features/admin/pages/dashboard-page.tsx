import { useEffect, useState } from "react";
import { Link } from "react-router";
import { AlertBanner, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import {
  UsersIcon,
  CircleHelpIcon,
  TriangleAlertIcon,
  ShieldCheckIcon,
  ListChecksIcon,
  SettingsIcon,
  UserIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";
import { useSession } from "@/shared/session/session-store";
import {
  HealthHeader,
  ActivityCard,
  type ActiveRole,
  type Overview,
  type Period,
  panel,
  heading,
  dash,
  dot,
  Events,
  link,
} from "@/features/admin/components/dashboard-cards";

const shortcuts = [
  ["customers", UsersIcon, "users/customers"],
  ["staff", ShieldCheckIcon, "users/staff"],
  ["supportFlags", CircleHelpIcon, "support-flags"],
  ["audit", ListChecksIcon, "audit"],
  ["reported", TriangleAlertIcon, "reports"],
  ["settings", SettingsIcon, "settings"],
] as const;

/** The links to the pages used most. */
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

/** The admin's first page: how the platform is doing. */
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
      <HealthHeader data={data} online={online} days={days} choose={choose} />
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
      <ActivityCard days={days} active={active} loading={loading} activeOf={activeOf} data={data} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Events data={data} days={days} />
        <Shortcuts />
      </div>
    </>
  );
}
