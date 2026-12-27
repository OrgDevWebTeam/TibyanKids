import { useEffect, useState } from "react";
import { AlertBanner, Skeleton } from "@tibyan/ui";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList, pageRange } from "@/features/admin/utils/audit-format";
import {
  getPayments,
  isRefundable,
  type Refundable,
  type Days,
  type MoneyRecord,
  type MoneyRecords,
} from "@/features/admin/utils/revenue";
import { formatAmount } from "@/features/admin/utils/subscriptions";
import { ChevronBackIcon, ChevronForwardIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { RefundDialog } from "./refund-dialog";

// The payments and refunds behind the total of the Revenue page, for the same days, and the
// button that gives a payment back.

const gap = "…",
  dash = "—";
const tool =
  "rounded-control px-3 py-2 font-bold text-primary disabled:opacity-50 aria-[current=page]:bg-secondary " +
  FOCUS_RING;

/** The payments of the period, page by page. */
export function RevenuePayments({
  token,
  range,
  changed,
}: {
  token: string;
  range: Days;
  /** A refund changes the totals of the page too. */
  changed: () => void;
}) {
  const { dict, locale } = useI18n();
  const { admin } = dict;
  const t = admin.revenue.records;
  const { from, to } = range;
  const [page, turn] = useState(1);
  const [revision, retry] = useState(0);
  const key = page + "-" + revision;
  const [refunding, refund] = useState<Refundable>();
  const [loaded, set] = useState<{ key: string; data: MoneyRecords | null }>();
  useEffect(() => {
    let live = true;
    void getPayments(token, { from, to }, page).then((result) => {
      if (live) set({ key, data: result.ok ? result.data : null });
    });
    return () => {
      live = false;
    };
  }, [token, from, to, page, key]);

  const data = loaded?.key === key ? loaded.data : undefined;
  const n = (value: number) => formatNumber(locale, value);
  const shown = data && pageRange(page, data.limit, data.total);
  return (
    <section
      aria-labelledby="revenue-payments"
      aria-busy={data === undefined}
      className="min-w-0 overflow-hidden rounded-card border border-line bg-surface text-sm"
    >
      <div className="p-5">
        <h2 id="revenue-payments" className="text-lg font-bold">
          {t.title}
        </h2>
        <p className="text-ink-muted">{t.help}</p>
      </div>
      {data === null ? (
        <div className="px-5 pb-5">
          <AlertBanner tone="danger" title={t.error}>
            <button
              type="button"
              className={"font-bold text-primary underline " + FOCUS_RING}
              onClick={() => retry((v) => v + 1)}
            >
              {admin.audit.retry}
            </button>
          </AlertBanner>
        </div>
      ) : (
        <ResizableTable
          name="revenue-payments"
          className="w-full min-w-[900px] max-lg:text-xs [&_td]:px-2 [&_td]:py-3 lg:[&_td]:px-4 [&_th]:px-2 [&_th]:py-3 [&_th]:text-start lg:[&_th]:px-4"
        >
          <caption className="sr-only">{t.title}</caption>
          <thead className="bg-surface-muted text-xs text-ink-muted">
            <tr>
              {[t.date, t.receipt, t.customer, t.plan, t.type, t.paidWith, t.amount, ""].map(
                (label) => (
                  <th key={label} scope="col">
                    {label || <span className="sr-only">{t.actions}</span>}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {data
              ? data.items.map((row) => (
                  <Row
                    key={row.id}
                    row={row}
                    currency={data.currency}
                    timeZone={data.timeZone}
                    refund={refund}
                  />
                ))
              : [0, 1, 2].map((i) => (
                  <tr key={i}>
                    <td colSpan={8}>
                      <Skeleton className="h-6 w-full motion-reduce:animate-none" />
                    </td>
                  </tr>
                ))}
          </tbody>
        </ResizableTable>
      )}
      {data && shown && (
        <nav aria-label={t.pages} className="flex flex-wrap items-center gap-1 p-3">
          <span className="me-auto text-ink-muted">
            {admin.reports.showing} <bdi>{[n(shown.from), n(shown.to)].join("–")}</bdi>{" "}
            {admin.reports.of} {n(data.total)}
          </span>
          <button
            type="button"
            className={tool}
            disabled={page <= 1}
            aria-label={admin.audit.previous}
            onClick={() => turn(page - 1)}
          >
            <ChevronBackIcon className="size-4" />
          </button>
          {pageList(page, data.pages).map((item, i) =>
            item === "gap" ? (
              <span key={"gap" + i}>{gap}</span>
            ) : (
              <button
                key={item}
                type="button"
                className={tool}
                aria-current={item === page ? "page" : undefined}
                onClick={() => turn(item)}
              >
                {n(item)}
              </button>
            ),
          )}
          <button
            type="button"
            className={tool}
            disabled={page >= data.pages}
            aria-label={admin.audit.next}
            onClick={() => turn(page + 1)}
          >
            <ChevronForwardIcon className="size-4" />
          </button>
        </nav>
      )}
      {data && refunding && (
        <RefundDialog
          token={token}
          row={refunding}
          currency={data.currency}
          close={() => refund(undefined)}
          changed={() => {
            refund(undefined);
            retry((v) => v + 1);
            changed();
          }}
        />
      )}
    </section>
  );
}

/** One payment. */
function Row({
  row,
  currency,
  timeZone,
  refund: open,
}: {
  row: MoneyRecord;
  currency: string;
  timeZone: string;
  refund: (row: Refundable) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.revenue.records;
  const refund = row.type === "refund";
  return (
    <tr className="hover:bg-surface-muted">
      <td className="whitespace-nowrap">
        <time dateTime={row.at}>
          {new Date(row.at).toLocaleString(locale === "ar" ? "ar-u-nu-latn" : "en-GB", {
            timeZone,
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </time>
      </td>
      <td className="whitespace-nowrap tabular-nums">
        <bdi className="select-all">{row.receipt ?? dash}</bdi>
      </td>
      <td className="[overflow-wrap:anywhere]">
        {row.customer ? (
          <bdi className="font-bold">{row.customer}</bdi>
        ) : (
          <span className="text-ink-muted">{t.deleted}</span>
        )}
      </td>
      <td>
        {row.planName?.[locale] ??
          { ...dict.subscription.names, ...dict.admin.subscriptions.types }[row.plan] ??
          row.plan}
      </td>
      <td>
        <span
          className={
            "inline-block rounded-md px-2 py-1 text-xs font-bold whitespace-nowrap " +
            (refund ? "bg-warning-tint text-warning" : "bg-success-tint text-success")
          }
        >
          {t.types[row.type]}
        </span>
      </td>
      <td className="[overflow-wrap:anywhere]">
        <bdi>{row.paidWith ?? dash}</bdi>
      </td>
      <td className={"font-bold whitespace-nowrap tabular-nums " + (refund ? "text-danger" : "")}>
        {formatAmount(locale, row.amount, currency)}
        {row.coupon && (
          <span className="block text-xs font-normal text-success">
            {dict.admin.coupons.line
              .replace("{code}", row.coupon.code)
              .replace("{percent}", formatNumber(locale, row.coupon.percent))}
          </span>
        )}
      </td>
      <td>
        {isRefundable(row) && (
          <button
            type="button"
            className={"font-bold whitespace-nowrap text-primary underline " + FOCUS_RING}
            aria-label={[
              row.refund.waiting ? t.checkRefund : t.refund,
              row.receipt ?? row.customer,
            ].join(" ")}
            onClick={() => open(row)}
          >
            {row.refund.waiting ? t.checkRefund : t.refund}
          </button>
        )}
      </td>
    </tr>
  );
}
