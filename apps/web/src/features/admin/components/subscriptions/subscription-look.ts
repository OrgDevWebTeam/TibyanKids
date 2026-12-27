import type { AccountType, PlanNames } from "@/features/admin/utils/subscriptions";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";

// Parents and their plans, and a window to change or cancel each. No payment is taken or given back
// here. The type and the page are in the address. The search is not, because it can be a name or an email.

export const size = 8;
export const dash = "—",
  dot = " · ",
  gap = "…",
  colon = ": ";
export const card = "min-w-0 rounded-card border border-line bg-surface";
export const tool =
  "rounded-control px-3 py-2 font-bold text-primary disabled:opacity-50 aria-[current=page]:bg-secondary " +
  FOCUS_RING;
export const BADGES: Record<AccountType, string | undefined> = {
  free: "bg-surface-muted text-ink",
  starter: "bg-info-tint text-info",
  family: "bg-secondary text-on-secondary",
  family_plus: "bg-warning-tint text-warning",
  custom: "bg-success-tint text-success",
};

export function useText(plans: PlanNames = {}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.subscriptions;
  const names: Record<string, string> = { ...dict.subscription.names, ...t.types };
  const type = (name: AccountType) => plans[name]?.[locale] ?? names[name] ?? name;
  return { t, admin: dict.admin, per: dict.subscription.per, locale, type };
}
