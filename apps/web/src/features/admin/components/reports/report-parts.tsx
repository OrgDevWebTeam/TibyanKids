import type { ReactNode } from "react";
import { Skeleton } from "@tibyan/ui";
import { shortId } from "@/features/admin/utils/audit-format";
import type { Person } from "@/features/admin/components/support-flags";
import {
  BellIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  GraduationCapIcon,
  InboxIcon,
  LoaderCircleIcon,
  UserIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import type { TeacherProblemType } from "@/shared/utils/report-form";
import { useI18n } from "@/shared/i18n/locale-data";

// The Platform Admin's reports about the app (docs/contracts/admin-reports.md). It lists
// every report. Those about content are the Review Admin's to decide, so they are only read here.

export const path = "/api/v1/admin/reports";
export const size = 6;
export const periods = ["7", "30", "90"] as const;
export const statuses = ["new", "in_progress", "resolved", "dismissed"] as const;
export const NOTE_MAX = 500;
export type State = (typeof statuses)[number];

type Row = {
  id: string;
  reference: string | null;
  /** null: the account was deleted. */
  reporter: Person | null;
  /** "child": sent from the child's login, with the parent's account. */
  reporterRole: string | null;
  subject: string | null;
  type: TeacherProblemType | "content";
  /** false: the Review Admin decides it. */
  manageable: boolean;
  problem: string | null;
  status: State;
  createdAt: string;
  assignedTo: Person | null;
};

type Numbers = {
  total: number;
  new: number;
  inProgress: number;
  resolved: number;
  medianMs: number | null;
};
export type ReportsPage = {
  items: Row[];
  total: number;
  pages: number;
  metrics: { current: Numbers; before: Numbers | null };
};

type Activity = {
  kind: "received" | "assigned" | "resolved" | "dismissed";
  at: string;
  by?: string | null;
  to?: string | null;
};
export type Detail = {
  report: Row & {
    version: number;
    description: string | null;
    reason: "inappropriate" | "incorrect" | "not_for_age" | "other" | null;
    note: string | null;
    activity: Activity[];
  };
  owners: Person[];
};
/** What was just closed, for the banner over the list. */
export type Closed = { reference: string | null; status: State; notified: boolean };

export const empty = { days: "30", search: "", role: "", status: "", page: 1 };
export const panel =
  "min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 [overflow-wrap:anywhere]";
export const link = "font-bold text-primary underline " + FOCUS_RING;
export const tool =
  "rounded-control px-3 py-2 font-bold text-primary disabled:opacity-50 aria-[current=page]:bg-secondary " +
  FOCUS_RING;
export const dash = "—",
  dot = " · ",
  gap = "…",
  crumb = " › ";

export function useText() {
  const { dict, locale } = useI18n();
  const admin = dict.admin;
  const t = admin.reports;
  return {
    t,
    admin,
    reasons: dict.reviewAdmin,
    locale,
    n: (value: number) => value.toLocaleString(locale),
    name: (person: Person | null) =>
      person ? (person.name ?? shortId(person.id)) : admin.flags.unassigned,
    role: (value: string | null) =>
      admin.audit.roles[value as keyof typeof admin.audit.roles] ?? admin.customers.unavailable,
    type: (report: Row) => (report.type === "other" && report.problem) || t.types[report.type],
    time: (at: string) =>
      new Date(at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }),
  };
}

/** "Today", "Yesterday", then the day and month. */
export function day(at: string, locale: string) {
  const midnight = (date: Date) => new Date(date).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(new Date(at)) - midnight(new Date())) / 86_400_000);
  return days === 0 || days === -1
    ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(days, "day")
    : new Date(at).toLocaleDateString(locale, { day: "numeric", month: "short" });
}

/** "1.5 days", in the largest unit that gives at least one. */
function duration(ms: number, locale: string) {
  const [unit, length] =
    ms >= 86_400_000
      ? (["day", 86_400_000] as const)
      : ms >= 3_600_000
        ? (["hour", 3_600_000] as const)
        : (["minute", 60_000] as const);
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "long",
    maximumFractionDigits: 1,
  }).format(ms / length);
}

/** The account that reported: its name, its whole id, and its role. Never anything of the child. */
export function Reporter({ report }: { report: Row }) {
  const { t, admin, role } = useText();
  const { reporter, reporterRole } = report;
  const child = reporterRole === "child";
  return (
    <div className="flex items-start gap-2">
      <RoleIcon role={reporterRole} />
      <div className="min-w-0 font-normal">
        <span className="block font-bold [overflow-wrap:anywhere]">
          <bdi>{reporter ? (reporter.name ?? admin.customers.unavailable) : t.deletedAccount}</bdi>
        </span>
        {reporter && (
          <bdi className="block text-xs whitespace-nowrap text-ink-muted tabular-nums select-all in-data-resized:whitespace-normal">
            {reporter.id}
          </bdi>
        )}
        <span className="block text-xs text-ink-muted">
          {role(child ? "parent" : reporterRole)}
          {child && dot + t.throughChild}
        </span>
      </div>
    </div>
  );
}

function RoleIcon({ role }: { role: string | null }) {
  const Icon = role === "teacher" ? GraduationCapIcon : UserIcon;
  return <Icon className="size-4 shrink-0 text-primary" />;
}

const CHIPS = {
  new: [BellIcon, "bg-info-tint text-info"],
  in_progress: [LoaderCircleIcon, "bg-info-tint text-info"],
  resolved: [CircleCheckIcon, "bg-success-tint text-success"],
  dismissed: [CircleXIcon, "bg-surface-muted text-ink-muted"],
} as const;
export function Chip({ status }: { status: State }) {
  const { t } = useText();
  const [Icon, look] = CHIPS[status];
  return (
    <span
      className={
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold whitespace-nowrap " +
        look
      }
    >
      <Icon className="size-3.5" />
      {t[status]}
    </span>
  );
}

export function Kpis({ metrics, loading }: { metrics?: ReportsPage["metrics"]; loading: boolean }) {
  const { t, n, locale } = useText();
  const current = metrics?.current;
  const before = metrics?.before;
  /** A number beside the same number a week ago. */
  function trend(now: number | null | undefined, then: number | null | undefined): ReactNode {
    if (typeof now !== "number" || typeof then !== "number") return t.noEvidence;
    if (now === then) return dash + " " + t.noChange;
    const up = now > then;
    const change =
      then === 0
        ? ""
        : new Intl.NumberFormat(locale, { style: "percent" }).format(Math.abs(now - then) / then);
    return (
      <>
        <ChevronDownIcon className={"inline size-3 " + (up ? "rotate-180" : "")} />{" "}
        {[up ? t.up : t.down, change, t.week].filter(Boolean).join(" ")}
      </>
    );
  }
  const cards = [
    [t.every, InboxIcon, current && n(current.total), trend(current?.total, before?.total)],
    [t.new, BellIcon, current && n(current.new), trend(current?.new, before?.new)],
    [
      t.in_progress,
      LoaderCircleIcon,
      current && n(current.inProgress),
      trend(current?.inProgress, before?.inProgress),
    ],
    [
      t.resolved,
      CheckIcon,
      current && n(current.resolved),
      trend(current?.resolved, before?.resolved),
    ],
    [
      t.median,
      ClockIcon,
      typeof current?.medianMs === "number" ? duration(current.medianMs, locale) : undefined,
      trend(current?.medianMs, before?.medianMs),
    ],
  ] as const;
  return (
    <div
      className="grid grid-cols-2 gap-4 lg:grid-cols-5 max-lg:[&>:first-child]:col-span-2"
      aria-busy={loading}
    >
      {cards.map(([label, Icon, value, change]) => (
        <section
          key={label}
          className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-5"
        >
          <div className="flex items-center justify-between gap-1">
            <h2 className="text-sm font-medium text-ink-muted">{label}</h2>
            <span className="rounded-control bg-secondary p-2 text-primary">
              <Icon className="size-5" />
            </span>
          </div>
          {loading ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <>
              <strong className="text-3xl">{value ?? dash}</strong>
              <p className="text-xs text-ink-muted">{change}</p>
            </>
          )}
        </section>
      ))}
    </div>
  );
}
