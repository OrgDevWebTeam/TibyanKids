import type { ReactNode } from "react";
import type { Coupon, CouponState } from "@/features/admin/utils/coupons";
import { FOCUS_RING } from "@/shared/components/frame-look";

// Coupons, each made and saved by itself (docs/contracts/admin-coupons.md): a code, how much it
// takes off a payment, who can use it, for how long and for how many families.

export const PERCENT = "%",
  DOT = " · ";
export const PANEL = "min-w-0 rounded-card border border-line bg-surface p-5 lg:p-6";
export const FIELD = `h-10 min-w-0 rounded-lg border border-control bg-surface px-3 text-sm font-medium text-ink hover:border-control-hover focus:border-primary aria-[invalid=true]:border-danger ${FOCUS_RING}`;
export const LOOKS: Record<CouponState, string> = {
  live: "bg-success-tint text-success",
  scheduled: "bg-info-tint text-info",
  used_up: "bg-warning-tint text-warning",
  expired: "bg-danger-tint text-danger",
  off: "bg-surface-muted text-ink-muted",
};

export const joined = (items: Coupon["plans"], locale: "en" | "ar") =>
  items.map(({ name }) => name[locale]).join(locale === "ar" ? "، " : ", ");

export type Asking = {
  path: string;
  values: Record<string, unknown>;
  title: string;
  summary: ReactNode;
  risk: string;
  conflict: string;
  success: string;
};
