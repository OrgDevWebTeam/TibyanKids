import {
  formatAmount,
  type AccountRow,
  type PlanNames,
  type UsedCoupon,
} from "@/features/admin/utils/subscriptions";
import { Avatar } from "@/shared/components/frame-look";
import { formatNumber } from "@/shared/i18n/format";
import { dash, dot, colon, tool, BADGES, useText } from "./subscription-look";

/** One family's subscription. */
export function Account({
  row,
  timeZone,
  names,
  manage,
}: {
  row: AccountRow;
  timeZone: string;
  names: PlanNames | undefined;
  manage: (row: AccountRow) => void;
}) {
  const { t, admin, per, locale, type } = useText(names);
  // A plan an admin gave has no payments either
  const granted = row.state === "granted";
  const free = row.type === "free" || granted;
  // Each fact is said once: when the receipt is of the payment that activated the plan, its day and its
  // coupon are already beside it, and a next payment of the usual price needs only its day
  const activated =
    row.activated ?? (row.paymentStartedAt ? { at: row.paymentStartedAt, coupon: null } : null);
  const sameReceipt = !free && !!activated && activated.at === row.receipt?.paidAt;
  const usualPrice = row.nextPayment?.amount === row.pays?.amount;
  const day = (at: string) => (
    <time dateTime={at}>
      {new Date(at).toLocaleDateString(locale === "ar" ? "ar-u-nu-latn" : "en-GB", {
        timeZone,
        day: "numeric",
        month: "short",
        year: "numeric",
      })}
    </time>
  );
  const couponText = ({ code, percent }: UsedCoupon) =>
    admin.coupons.line.replace("{code}", code).replace("{percent}", formatNumber(locale, percent));
  const unavailable = <span className="text-ink-muted">{admin.customers.unavailable}</span>;
  return (
    <tr className="hover:bg-surface-muted">
      <td>
        {/* All of it on one line; in a column made narrower it wraps, never cut */}
        <bdi className="text-xs whitespace-nowrap tabular-nums select-all in-data-resized:whitespace-normal">
          {row.id}
        </bdi>
      </td>
      <td>
        <div className="flex items-center gap-2">
          <Avatar name={row.name ?? "?"} size="top" letters={2} />
          <div className="max-w-52 min-w-24 [overflow-wrap:anywhere] in-data-resized:min-w-0">
            <span className="block font-bold">
              <bdi>{row.name ?? admin.customers.unavailable}</bdi>
            </span>
            <span className="text-xs text-ink-muted">{admin.audit.roles.parent}</span>
          </div>
        </div>
      </td>
      <td>
        <span
          className={
            "inline-block rounded-md px-2 py-1 text-xs font-bold whitespace-nowrap " +
            (BADGES[row.type] ?? "bg-surface-muted text-ink")
          }
        >
          {type(row.type)}
        </span>
        {row.state && row.state !== "active" && (
          <span className="mt-1 block text-xs text-ink-muted">{t.states[row.state]}</span>
        )}
      </td>
      <td className="whitespace-nowrap">
        {activated ? (
          <>
            {day(activated.at)}
            {activated.coupon && (
              <span className="block max-w-36 text-xs whitespace-normal text-success">
                {(activated.coupon.percent === 100 ? t.byCoupon : t.withCoupon) +
                  colon +
                  couponText(activated.coupon)}
              </span>
            )}
            {activated.coupon?.percent === 100 && row.paymentStartedAt && (
              <span className="block text-xs text-ink-muted">
                {t.payingSince} {day(row.paymentStartedAt)}
              </span>
            )}
          </>
        ) : (
          <span className="text-ink-muted">
            {free ? dash : row.state === "trialing" ? t.afterTrial : t.notStarted}
          </span>
        )}
      </td>
      <td className="whitespace-nowrap">
        {row.pays ? (
          <>
            <bdi>{formatAmount(locale, row.pays.amount, row.pays.currency)}</bdi>
            {row.pays.cycle && " " + per[row.pays.cycle]}
            {row.nextPayment && (
              <span className="block text-xs text-ink-muted">
                {t.nextCoupon + colon}
                {!usualPrice && (
                  <>
                    <bdi>
                      {formatAmount(locale, row.nextPayment.amount, row.nextPayment.currency)}
                    </bdi>
                    {dot}
                  </>
                )}
                {day(row.nextPayment.at)}
              </span>
            )}
            {row.nextCoupon && (
              <span className="block text-xs text-success">
                {(row.nextPayment ? t.withCoupon : t.nextCoupon) +
                  colon +
                  couponText(row.nextCoupon)}
              </span>
            )}
          </>
        ) : (
          unavailable
        )}
      </td>
      <td>
        {free ? (
          <span className="font-bold">{t.noPayment}</span>
        ) : row.method ? (
          <div className="max-w-52 min-w-24 [overflow-wrap:anywhere] in-data-resized:min-w-0">
            <span className="block font-bold">{t.methods[row.method.provider]}</span>
            <span className="block text-xs text-ink-muted">
              <bdi>{row.method.label}</bdi>
            </span>
            {row.payer?.name && row.payer.name !== row.name && (
              <span className="block text-xs text-ink-muted">
                {t.billedTo} <bdi>{row.payer.name}</bdi>
              </span>
            )}
          </div>
        ) : (
          unavailable
        )}
      </td>
      <td className="whitespace-nowrap">
        {row.receipt ? (
          <>
            <span className="block font-bold tabular-nums">
              <bdi className="select-all">{row.receipt.number}</bdi>
            </span>
            <span className="text-xs text-ink-muted">
              {!sameReceipt && day(row.receipt.paidAt)}
              {row.receipt.refunded && (sameReceipt ? "" : dot) + t.refunded}
            </span>
            {typeof row.receipt.amount === "number" && (
              <span className="block text-xs">
                {t.charged + colon}
                <bdi className="font-bold">
                  {formatAmount(locale, row.receipt.amount, row.receipt.currency ?? "USD")}
                </bdi>
              </span>
            )}
            {row.receipt.coupon && !sameReceipt && (
              <span className="block text-xs text-success">{couponText(row.receipt.coupon)}</span>
            )}
          </>
        ) : (
          <span className="text-ink-muted">{t.noReceipt}</span>
        )}
      </td>
      <td>
        <button
          type="button"
          className={tool}
          aria-label={t.manage.open + colon + (row.name ?? row.id)}
          onClick={() => manage(row)}
        >
          {t.manage.open}
        </button>
      </td>
    </tr>
  );
}
