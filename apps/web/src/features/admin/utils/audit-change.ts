import type { AuditEvent } from "@/features/admin/api/admin-api";
import { aboutAction } from "./audit-catalog";
import { fill } from "@/shared/utils/session-format";
import type { Dictionary } from "@/shared/i18n/locale-data";

// The API writes plans and coupons into the log as short codes: "family, monthly, active, +2 months".
// Here they are said in the admin's language. A part this version does not know stays as it is.

/** A plan's change in words. */
export function planWords(text: string, dict: Dictionary) {
  const { subscriptions, audit } = dict.admin;
  const p = audit.planChange;
  const words: Record<string, string> = {
    ...dict.subscription.names,
    ...subscriptions.types,
    ...subscriptions.states,
    ...p.words,
  };
  return text
    .split(", ")
    .map((part) => {
      if (Object.hasOwn(words, part)) return words[part];
      const [, kind, date] = /^(ends|from|until) (\d{4}-\d{2}-\d{2})$/.exec(part) ?? [];
      if (kind && date) return fill(p[kind as "ends" | "from" | "until"], { date });
      const [, months] = /^\+(\d+) months$/.exec(part) ?? [];
      if (months) return fill(p.more, { count: months });
      const [, percent] = /^(\d+)% off$/.exec(part) ?? [];
      if (percent) return fill(p.off, { percent });
      return part;
    })
    .join(" · ");
}

/** What changed in a plan, a coupon or a payment. Null for any other event. */
export function planChange({ action, meta = {} }: AuditEvent, dict: Dictionary) {
  const plan = action.startsWith("subscription.") || action.startsWith("billing.");
  if (!plan && action !== "coupon.used") return null;
  if (aboutAction(action)?.category !== "payments") return null;
  const about = action === "coupon.used" || action.startsWith("billing.coupon_") ? meta.field : "";
  const to = meta.newValue && planWords(meta.newValue, dict);
  if (meta.oldValue && to) return { about, from: planWords(meta.oldValue, dict), to };
  return about || to ? { about, from: "", to: to ?? "" } : null;
}
