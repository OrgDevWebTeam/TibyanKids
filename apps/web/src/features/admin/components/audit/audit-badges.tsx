import { StatusBadge } from "@tibyan/ui";
import type { ReactNode } from "react";
import type { AuditEvent, AuditResult } from "@/features/admin/api/admin-api";
import { type AuditCategory, aboutAction } from "@/features/admin/utils/audit-catalog";
import { planChange } from "@/features/admin/utils/audit-change";
import {
  CalendarIcon,
  CircleHelpIcon,
  CreditCardIcon,
  EyeIcon,
  ListChecksIcon,
  LockIcon,
  RocketIcon,
  SettingsIcon,
  UserIcon,
} from "@/shared/components/dashboard-icons";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

const KIND_STYLE: Record<
  AuditCategory,
  { style: string; Icon: (props: { className?: string }) => ReactNode }
> = {
  security: { style: "bg-danger-tint text-danger", Icon: LockIcon },
  accounts: { style: "bg-secondary text-on-secondary", Icon: UserIcon },
  children: { style: "bg-warning-tint text-warning", Icon: EyeIcon },
  consent: { style: "bg-info-tint text-info", Icon: ListChecksIcon },
  sessions: { style: "bg-surface-muted text-ink-muted", Icon: CalendarIcon },
  content: { style: "bg-secondary text-on-secondary", Icon: RocketIcon },
  payments: { style: "bg-info-tint text-info", Icon: CreditCardIcon },
  support: { style: "bg-warning-tint text-warning", Icon: CircleHelpIcon },
  platform: { style: "bg-surface-muted text-ink-muted", Icon: SettingsIcon },
};

/** The event type's chip: its own icon and colour per kind, and the event's name. */
export function EventChip({ action }: { action: string }) {
  const { dict } = useI18n();
  const { style, Icon } = KIND_STYLE[aboutAction(action)?.category ?? "platform"];
  const label = (dict.admin.audit.actions as Record<string, string>)[action] ?? action;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-sm leading-5 font-medium ${style}`}
    >
      <Icon className="size-4 shrink-0" />
      {label}
    </span>
  );
}

/** The coupon, and the plan before and after, under the event type. */
export function PlanChange({ event }: { event: AuditEvent }) {
  const { dict, locale } = useI18n();
  const change = planChange(event, dict);
  if (!change) return null;
  const { about, from, to } = change;
  return (
    <span className="text-sm leading-5 font-medium [overflow-wrap:anywhere] text-ink">
      {about && <bdi className="block font-bold">{about}</bdi>}
      {from && (
        <>
          <bdi className="text-ink-muted">{from}</bdi> {locale === "ar" ? "←" : "→"}{" "}
        </>
      )}
      <bdi>{to}</bdi>
    </span>
  );
}

const RISK_TONE = { high: "danger", medium: "warning", low: "neutral" } as const;

/** How risky the action is. */
export function RiskBadge({ action }: { action: string }) {
  const { dict } = useI18n();
  const risk = aboutAction(action)?.risk;
  return risk ? (
    <StatusBadge tone={RISK_TONE[risk]}>{dict.admin.audit.risks[risk]}</StatusBadge>
  ) : null;
}

const RESULT_TONE = { success: "success", denied: "danger", failure: "warning" } as const;

/** Whether the action worked. */
export function ResultBadge({ result }: { result: AuditResult }) {
  const { dict } = useI18n();
  return <StatusBadge tone={RESULT_TONE[result]}>{dict.admin.audit.results[result]}</StatusBadge>;
}

/** "06 Dec 2026" ("6 ديسمبر 2026") and "11:42:08", in the admin's own time zone. */
export function when(locale: "ar" | "en", at: string) {
  const date = new Date(at);
  const minutes = -date.getTimezoneOffset();
  const hours = `${Math.trunc(Math.abs(minutes) / 60)}${minutes % 60 ? `:${String(Math.abs(minutes) % 60).padStart(2, "0")}` : ""}`;
  return {
    // The design writes the day first in English too (British order), and without a leading
    // zero in Arabic.
    day:
      locale === "en"
        ? new Intl.DateTimeFormat("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }).format(date)
        : formatDate(locale, date, { day: "numeric", month: "long", year: "numeric" }),
    /** "UTC+3", as the event detail shows it. */
    zone: `UTC${minutes < 0 ? "−" : "+"}${hours}`,
    time: formatDate(locale, date, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }),
  };
}

/** Gives a role's name, or "unknown". */
export function useRoleName() {
  const { roles, unknown } = useI18n().dict.admin.audit;
  return (value?: string) =>
    value ? ((roles as Record<string, string>)[value] ?? value) : unknown;
}

export const CELL = "px-4 py-3 align-middle";
