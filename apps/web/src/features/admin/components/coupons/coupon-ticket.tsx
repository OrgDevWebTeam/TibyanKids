import { formatAmount } from "@/features/admin/utils/subscriptions";
import { useState } from "react";
import type { Coupon } from "@/features/admin/utils/coupons";
import { fill } from "@/shared/utils/auth-rules";
import { TrashIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { DOT, LOOKS, joined } from "./coupon-look";

/** One coupon: what it gives, what it is now, and how much of it is used. */
export function Ticket({
  coupon,
  timeZone,
  onAction,
}: {
  coupon: Coupon;
  timeZone: string;
  onAction: (action: "turn-off" | "turn-on" | "delete") => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.coupons;
  const [copied, setCopied] = useState(false);
  const {
    code,
    percent,
    plans,
    holders,
    startsAt,
    endsAt,
    duration,
    maxFamilies,
    used,
    money,
    state,
  } = coupon;
  const day = (time: number) =>
    formatDate(locale, new Date(time), {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone,
    });
  const n = (value: number) => formatNumber(locale, value);
  const button = `min-h-9 rounded-lg px-2 text-sm font-bold hover:bg-secondary ${FOCUS_RING}`;
  return (
    <li
      aria-label={code}
      className="flex min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-3xl leading-9 font-extrabold text-ink">
          {fill(t.off, { percent: n(percent) })}
        </p>
        <span className={`rounded-full px-3 py-1 text-xs leading-5 font-bold ${LOOKS[state]}`}>
          {t.states[state]}
        </span>
      </div>
      <button
        type="button"
        aria-label={`${t.copy}: ${code}`}
        className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border-2 border-dashed border-control bg-background px-4 hover:border-primary ${FOCUS_RING}`}
        onClick={() => {
          navigator.clipboard.writeText(code).then(
            () => setCopied(true),
            () => undefined,
          );
        }}
      >
        <bdi dir="ltr" className="truncate text-lg font-extrabold tracking-widest text-ink">
          {code}
        </bdi>
        <span role="status" className="shrink-0 text-sm font-bold text-primary">
          {copied ? t.copied : t.copy}
        </span>
      </button>
      <dl className="grid gap-2 text-sm [&_dd]:text-end [&_dd]:font-bold [&_dt]:text-ink-muted [&>div]:flex [&>div]:justify-between [&>div]:gap-4">
        <div>
          <dt>{t.holders}</dt>
          <dd>{joined(holders, locale) || t.everyone}</dd>
        </div>
        <div>
          <dt>{t.worksFor}</dt>
          <dd>{joined(plans, locale) || t.allPlans}</dd>
        </div>
        <div>
          <dt>{t.open}</dt>
          <dd>
            {endsAt
              ? [
                  duration && plural(locale, duration.count, t.units[duration.unit]),
                  // Its last day: it ends when the next one begins
                  fill(t.fromTo, {
                    from: day(Date.parse(startsAt)),
                    to: day(Date.parse(endsAt) - 1),
                  }),
                ]
                  .filter(Boolean)
                  .join(DOT)
              : fill(t.noEnd, { from: day(Date.parse(startsAt)) })}
          </dd>
        </div>
        <div>
          <dt>{t.usedBy}</dt>
          <dd>
            {maxFamilies === null
              ? fill(t.usedAny, { used: n(used) })
              : fill(t.usedOf, { used: n(used), all: n(maxFamilies) })}
          </dd>
        </div>
        {!!money?.payments && (
          <>
            <div>
              <dt>{t.charged}</dt>
              <dd>
                <bdi>{formatAmount(locale, money.charged, "USD")}</bdi>
              </dd>
            </div>
            <div>
              <dt>{t.takenOff}</dt>
              <dd>
                <bdi>{formatAmount(locale, money.off, "USD")}</bdi>
              </dd>
            </div>
          </>
        )}
        {used > 0 && !money?.payments && (
          <div>
            <dt>{t.charged}</dt>
            <dd>{t.notPaidYet}</dd>
          </div>
        )}
      </dl>
      {maxFamilies !== null && (
        <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-surface-muted">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${Math.min(100, (used / maxFamilies) * 100)}%` }}
          />
        </div>
      )}
      <div className="mt-auto flex justify-between gap-2 border-t border-line pt-3">
        {state === "off" ? (
          <button
            type="button"
            aria-label={`${t.actions["turn-on"]}: ${code}`}
            className={`${button} text-primary`}
            onClick={() => onAction("turn-on")}
          >
            {t.actions["turn-on"]}
          </button>
        ) : state === "expired" || state === "used_up" ? null : (
          <button
            type="button"
            aria-label={`${t.actions["turn-off"]}: ${code}`}
            className={`${button} text-primary`}
            onClick={() => onAction("turn-off")}
          >
            {t.actions["turn-off"]}
          </button>
        )}
        {used === 0 && (
          <button
            type="button"
            aria-label={`${t.actions.delete}: ${code}`}
            className={`${button} ms-auto inline-flex items-center gap-1.5 text-danger`}
            onClick={() => onAction("delete")}
          >
            <TrashIcon className="size-4" />
            {t.actions.delete}
          </button>
        )}
      </div>
    </li>
  );
}
