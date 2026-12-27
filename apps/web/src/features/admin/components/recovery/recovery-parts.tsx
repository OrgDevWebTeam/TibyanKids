import type { ReactNode } from "react";
import { LoaderCircleIcon, ShieldCheckIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";

// Account recovery for a parent (docs/contracts/admin-account-recovery.md). The API decides every
// step; this only shows the case it sends back.

export const sources = ["phone", "email", "in_person"] as const;
export const reasons = ["lost_email", "account_compromised"] as const;
export type CheckKey = "name" | "email" | "child" | "children" | "payment";

export type RecoveryCase = {
  id: string;
  reference: string;
  version: number;
  status: "active" | "stopped" | "expired" | "completed";
  source: (typeof sources)[number];
  /** The last two until December 2026. */
  reason: (typeof reasons)[number] | "lost_password" | "other";
  openedAt: string;
  account: { id: string; name: string | null; email: string; children: number | null } | null;
  flag: { id: string; reference: string; status: string } | null;
  identity: {
    required: number;
    matched: number;
    checks: { key: CheckKey; available: boolean; matched: boolean }[];
    /** Which payment question the account has an answer for. */
    payment: { receipt: boolean; card: boolean };
  };
  newEmail: string | null;
  result: null | {
    auditId: string;
    at: string;
    by: string | null;
    reset: "pending" | "sent" | "failed";
    flagResolved: boolean;
  };
};
export type Status = {
  account: { id: string; name: string | null; email: string };
  eligible: boolean;
  case: RecoveryCase | null;
};
export type Act = (
  path: string,
  body?: Record<string, unknown>,
) => Promise<{ matched?: boolean } | null>;

export const base = "/api/v1/admin/recovery";
export const panel =
  "min-w-0 space-y-5 rounded-card border border-line bg-surface p-5 [overflow-wrap:anywhere]";
export const link = "font-bold text-primary underline " + FOCUS_RING;
export const dot = " · ",
  slash = " / ",
  point = ". ";

export function useText() {
  const { dict, locale } = useI18n();
  const date = (at: string) =>
    new Date(at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  return {
    t: dict.admin.recovery,
    admin: dict.admin,
    locale,
    date,
    n: (value: number) => value.toLocaleString(locale),
  };
}

/** The furthest step this case allows. */
export function reachable(found: RecoveryCase | null | undefined): number {
  if (!found || found.status !== "active") return 1;
  if (found.identity.matched < found.identity.required) return 1;
  return found.newEmail ? 3 : 2;
}

export function Tag({ tone, children }: { tone: "info" | "success"; children: ReactNode }) {
  const Icon = tone === "info" ? LoaderCircleIcon : ShieldCheckIcon;
  return (
    <span
      className={
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold " +
        (tone === "info" ? "bg-info-tint text-info" : "bg-success-tint text-success")
      }
    >
      <Icon className="size-3.5" />
      {children}
    </span>
  );
}
