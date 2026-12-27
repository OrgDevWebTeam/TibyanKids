import { Link } from "react-router";
import { shortId } from "@/features/admin/utils/audit-format";
import type { Flag, Person } from "@/features/admin/components/support-flags";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { CircleAlertIcon, CircleCheckIcon, ClockIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";

export type Detail = Flag & {
  version: number;
  description: string;
  /** null for a flag the platform raised. */
  creator: Person | null;
  /** Of a shared login: the two places and when. */
  places: { country: string | null; timeZone: string | null; at: string }[] | null;
  history: (Pick<Flag, "owner" | "status" | "priority"> & { at: string; actor: Person | null })[];
  notes: { at: string; author: Person; text: string }[];
  resolution: null | { by: Person; at: string; outcome: string; note: string };
};
export type Result = {
  flag: Detail;
  owners: Person[];
  events: { createdAt: string; action: string }[];
};
export const empty = { search: "", priority: "", owner: "", status: "all", page: 1 };
export const link = "text-primary underline font-bold " + FOCUS_RING;
export const tool =
  "rounded-control px-3 py-2 font-bold text-primary disabled:opacity-50 aria-[current=page]:bg-secondary " +
  FOCUS_RING;
export const panel =
  "min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 [overflow-wrap:anywhere]";
export const gapLabel = "…",
  dot = " · ",
  slash = " / ";
export const size = 6;
/** The words of the flags. */
export function useLabels() {
  const { dict, locale } = useI18n();
  const { flags: t, pages, audit, customers: c, staffModule: s, recovery } = dict.admin;
  const name = (person: Person | null) =>
    person ? person.name || shortId(person.id) : t.unassigned;
  const date = (at: string) =>
    new Date(at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  const roleOf = (target: Flag["target"]) =>
    target.type === "Child"
      ? t.child
      : target.role === "reviewer"
        ? c.reviewer
        : target.role
          ? audit.roles[target.role]
          : c.unavailable;
  // Only the name, also for two admins with the same one
  const adminName = (person: Person) => person.name || c.unavailable;
  const author = (person: Person | null) => (person ? name(person) : t.system);
  const reasonOf = (flag: Flag) => (flag.automatic ? t.automatic[flag.automatic] : flag.reason);
  return {
    ...{ roleOf, t, c, pages, audit, s, locale, name, date, recovery },
    ...{ adminName, author, reasonOf },
  };
}
/** The person a flag is about. Their name opens their details. */
export function Account({ target }: { target: Flag["target"] }) {
  const { c, locale } = useLabels();
  const name = <bdi>{target.name || c.unavailable}</bdi>;
  if (target.type !== "User" || !target.id) return name;
  return (
    <Link
      className={link}
      to={`/${locale}/admin/users/${target.role === "parent" ? "customers" : "staff"}`}
      state={{ accountDetail: target.id }}
    >
      {name}
    </Link>
  );
}
/** How urgent a flag is, or its state. */
export function Chip({ value }: { value: Flag["priority"] | Flag["status"] }) {
  const { t } = useLabels();
  const Icon =
    value === "resolved"
      ? CircleCheckIcon
      : value === "open" || value === "in_progress"
        ? ClockIcon
        : value === "low"
          ? null
          : CircleAlertIcon;
  const colors = {
    low: "bg-surface-muted",
    medium: "bg-warning-tint text-warning",
    high: "bg-danger-tint text-danger",
    open: "bg-warning-tint text-warning",
    in_progress: "bg-secondary text-on-secondary",
    resolved: "bg-success-tint text-success",
  };
  return (
    <span
      className={
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold whitespace-nowrap " +
        colors[value]
      }
    >
      {Icon && <Icon className="size-3" />}
      {t[value]}
    </span>
  );
}
