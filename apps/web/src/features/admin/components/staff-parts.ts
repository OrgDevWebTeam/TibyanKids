import { useEffect, useState } from "react";
import type { Locale } from "@/shared/i18n/config";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";
import { usersPath } from "./customer-actions";
import { staffRoles, type Customer } from "@/features/admin/components/customers/action-fields";
import type { AuditEvent } from "@/features/admin/api/admin-api";
import type { AccountRow } from "@/features/admin/utils/subscriptions";
import { formatDate } from "@/shared/i18n/format";

export type Role = (typeof staffRoles)[number];

type Experience = {
  title: string;
  organization: string;
  location: string;
  from: string;
  to: string;
  current: boolean;
  taught: string;
};

export type Detail = Customer & {
  /** A parent's only. */
  plan?: Pick<AccountRow, "type" | "state"> & { name?: { en: string; ar: string } };
  joinedAt: string;
  /** What a parent accepted at sign-up. null: there is no record of it. */
  terms?: { version: string | null; at: string } | null;
  childConsentAt?: string | null;
  invitedBy: string | null;
  children: number;
  upcomingGroups: number;
  activity: Pick<AuditEvent, "action" | "result" | "createdAt">[];
  profile: null | {
    nationality: string | null;
    subjects: ("arabic" | "quran")[];
    yearsOfExperience: number | null;
    qualifications?: {
      name: string;
      institution: string;
      year: number;
    }[];
    experiences: Experience[];
    heldThisWeek: null;
  };
};
export const card =
  "rounded-card border border-line bg-surface p-5 space-y-4 text-sm [overflow-wrap:anywhere]";
export const dot = " · ";
export const arrow = " → ";
export const columns = ["child", "parent", ...staffRoles] as const;
// Reflect the routes on this branch. These labels never authorize an operation.
export const rules = [
  ["learn", "allowed", "family", "no", "no", "no", "no"],
  ["progress", "own", "family", "assigned", "no", "no", "observations"],
  ["consent", "no", "allowed", "no", "no", "no", "no"],
  ["message", "no", "linked", "linked", "no", "no", "no"],
  ["edit", "no", "no", "no", "allowed", "no", "allowed"],
  ["approve", "no", "no", "no", "no", "reviewRules", "reviewRules"],
  ["publish", "no", "no", "no", "eligible", "no", "eligible"],
  ["reports", "no", "no", "no", "allowed", "allowed", "allowed"],
  ["other", "no", "no", "no", "allowed", "allowed", "allowed"],
  ["manage", "no", "no", "no", "no", "no", "restricted"],
  ["settings", "no", "no", "no", "no", "no", "no"],
  ["log", "no", "no", "no", "no", "no", "allowed"],
] as const;

/** When the account was last used. */
export const showLastActive = (locale: Locale, at: string) =>
  formatDate(locale, new Date(at), { dateStyle: "medium", timeStyle: "short" });
/** The words of the staff pages. */
export function useLabels() {
  const { dict, locale } = useI18n();
  const { customers: t, staffModule: s, audit, pages } = dict.admin;
  return {
    t,
    s,
    audit,
    locale,
    pages,
    recovery: dict.admin.recovery,
    billing: dict.admin.subscriptions,
    planNames: {
      ...dict.subscription.names,
      ...dict.admin.subscriptions.types,
    } as Record<string, string>,
    roles: { ...audit.roles, reviewer: t.reviewer },
  };
}
/** Reads one account. */
export function useDetail(token: string, id?: string, customer = false) {
  const [revision, retry] = useState(0);
  const [loaded, set] = useState<{ id: string; revision: number; value: Detail | null }>();
  useEffect(() => {
    if (!id) return;
    let live = true;
    void apiRequest<{ user: Detail }>(
      usersPath + "/" + id + (customer ? "?scope=customers" : "?scope=staff"),
      { token },
    ).then((r) => {
      if (live) set({ id, revision, value: r.ok && r.data.user.id === id ? r.data.user : null });
    });
    return () => {
      live = false;
    };
  }, [token, id, revision, customer]);
  return {
    user: loaded && loaded.id === id && loaded.revision === revision ? loaded.value : undefined,
    retry: () => retry((v) => v + 1),
  };
}
