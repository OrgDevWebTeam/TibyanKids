import { apiRequest } from "@/shared/api/client";
import { type PlanText } from "./subscriptions";

// Coupons for one payment of a family (docs/contracts/admin-coupons.md). What is allowed always
// comes from the API.

export const COUPON_UNITS = ["day", "week", "month", "year"] as const;
export type CouponUnit = (typeof COUPON_UNITS)[number];
export const COUPON_STATES = ["live", "scheduled", "used_up", "expired", "off"] as const;
export type CouponState = (typeof COUPON_STATES)[number];
type PlanName = { key: string; name: PlanText };
export type Range = [number, number];

export type Coupon = {
  id: string;
  code: string;
  percent: number;
  /** What it takes something off. Empty: all plans. */
  plans: PlanName[];
  /** Who can use it, by the plan they have now ("free": none). Empty: everyone. */
  holders: PlanName[];
  startsAt: string;
  /** The first moment it does not work any more. null: it has no end. */
  endsAt: string | null;
  duration: { count: number; unit: CouponUnit } | null;
  /** null: any number of families. */
  maxFamilies: number | null;
  used: number;
  /** What it did to the payments, in the smallest unit of the currency. */
  money?: { payments: number; free: number; off: number; charged: number };
  state: CouponState;
};
export type CouponList = {
  coupons: Coupon[];
  plans: PlanName[];
  holders: PlanName[];
  currency?: string;
  limits: Record<"code" | "percent" | "duration" | "families", Range>;
  timeZone: string;
};
/** Reads the coupons. */
export const getCoupons = (token: string) =>
  apiRequest<CouponList>("/api/v1/admin/coupons", { token });

/** The form: every number is the text a person typed. null: no end, or any number. */
export type CouponDraft = {
  code: string;
  percent: string;
  /** Empty: all plans. null: not chosen yet. */
  plans: string[] | null;
  /** Empty: everyone. null: not chosen yet. */
  holders: string[] | null;
  /** Empty: now. */
  startsOn: string;
  count: string | null;
  unit: CouponUnit;
  families: string | null;
};

// Without 0, O, 1, I and L, which look alike on paper
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/** A code nobody can guess: "K7QM-2XRT". */
export function newCode(): string {
  const picked = Array.from(
    crypto.getRandomValues(new Uint32Array(8)),
    (value) => LETTERS[value % LETTERS.length],
  );
  return `${picked.slice(0, 4).join("")}-${picked.slice(4).join("")}`;
}

/** A new coupon with a made-up code. */
export const emptyCoupon = (): CouponDraft => ({
  code: newCode(),
  percent: "20",
  plans: null,
  holders: null,
  startsOn: "",
  count: "1",
  unit: "month",
  families: "100",
});

/** What to send, and the names of the fields that are wrong. */
export function readCoupon(draft: CouponDraft, limits: CouponList["limits"]) {
  const wrong: Record<string, "number" | "code" | "choice"> = {};
  const number = (field: string, text: string, [min, max]: Range) => {
    const value = /^\d{1,7}$/.test(text.trim()) ? Number(text) : NaN;
    if (!(value >= min && value <= max)) wrong[field] = "number";
    return value;
  };
  const code = draft.code.trim().toUpperCase();
  const [shortest, longest] = limits.code;
  if (code.length < shortest || code.length > longest || !/^[A-Z0-9-]+$/.test(code))
    wrong.code = "code";
  if (!draft.plans) wrong.plans = "choice";
  if (!draft.holders) wrong.holders = "choice";
  const values = {
    code,
    percent: number("percent", draft.percent, limits.percent),
    plans: draft.plans ?? [],
    holders: draft.holders ?? [],
    startsOn: draft.startsOn || null,
    duration:
      draft.count === null
        ? null
        : { count: number("duration", draft.count, limits.duration), unit: draft.unit },
    maxFamilies:
      draft.families === null ? null : number("families", draft.families, limits.families),
  };
  return { values, wrong };
}
