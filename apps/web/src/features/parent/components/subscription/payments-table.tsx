import { AlertBanner, Skeleton, StatusBadge, type StatusTone } from "@tibyan/ui";
import { type ReactNode, useCallback, useEffect, useId, useState } from "react";
import { ResizableTable } from "@/shared/components/resizable-table";
import { fill } from "@/shared/utils/auth-rules";
import { DownloadIcon } from "@/shared/components/dashboard-icons";
import { formatMoney } from "@/shared/utils/money";
import { longDay, planLabel } from "@/shared/utils/plans";
import { type Payment, getPayments } from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { ReceiptDialog } from "./receipt-dialog";
import { TEXT_LINK, couponText, paidWithText } from "./parts";

// The payments, newest first (Figma "Parent Dashboard", section 12A, Billing history and Receipts).
// A table from 640px; on phones each payment is a small card with the same five facts.

const NOTHING = "—";
const TONES: Record<Payment["status"], StatusTone> = {
  paid: "success",
  refunded: "neutral",
  failed: "danger",
  pending: "info",
};

/** Reads the family's payments. */
export function usePayments() {
  const [payments, setPayments] = useState<Payment[] | "failed">();
  const load = useCallback(async () => {
    const result = await getPayments();
    setPayments(result.ok ? result.data : "failed");
  }, []);
  useEffect(() => void load(), [load]);
  return { payments, reload: load };
}

type Props = {
  payments: ReturnType<typeof usePayments>["payments"];
  reload: () => Promise<void>;
  /** What to say when there are none. */
  empty: string;
  /** Show only the newest ones. */
  limit?: number;
};

/** The family's payments, with their receipts. */
export function PaymentsTable({ payments, reload, empty, limit }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const h = t.history;
  const { paidWith } = t.receipts;
  const id = useId();
  const [receipt, setReceipt] = useState<Payment>();

  if (payments === undefined) return <Skeleton className="h-40 w-full rounded-2xl" />;
  if (payments === "failed") {
    return (
      <AlertBanner
        tone="danger"
        action={
          <button type="button" className={TEXT_LINK} onClick={() => void reload()}>
            {t.tryAgain}
          </button>
        }
      >
        {h.failed}
      </AlertBanner>
    );
  }
  if (payments.length === 0) {
    return <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{empty}</p>;
  }

  const cell = (label: string, children: ReactNode, wide?: boolean) => (
    <td
      className={`flex items-center justify-between gap-4 sm:px-4 sm:py-4 ${
        wide ? "sm:max-lg:hidden lg:table-cell" : "sm:table-cell"
      }`}
    >
      <span className="text-sm leading-[22px] font-medium text-ink-muted sm:hidden">{label}</span>
      {children}
    </td>
  );

  return (
    <>
      <ResizableTable name="payments" className="w-full text-start">
        <thead className="max-sm:sr-only">
          <tr className="bg-background text-sm leading-[22px] text-ink-muted">
            {[h.date, h.plan, paidWith, h.amount, h.status, h.receipt].map((name) => (
              <th
                key={name}
                scope="col"
                className={`px-4 py-3 text-start font-bold first:rounded-s-xl last:rounded-e-xl ${
                  name === paidWith ? "max-lg:hidden" : ""
                }`}
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="flex flex-col gap-3 sm:table-row-group">
          {payments.slice(0, limit).map((payment) => {
            const date = longDay(locale, payment.date);
            return (
              <tr
                key={payment.id}
                className="flex flex-col gap-1 rounded-2xl border border-line p-4 leading-6 font-medium text-ink sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:p-0 sm:last:border-b-0"
              >
                {cell(h.date, date)}
                {cell(h.plan, planLabel(locale, t, payment.plan))}
                {cell(
                  paidWith,
                  <bdi className="min-w-0 break-words text-ink-muted max-sm:text-end">
                    {payment.paidWith
                      ? paidWithText(t, payment.paidWith)
                      : // The coupon is beside the amount
                        payment.coupon
                        ? NOTHING
                        : t.noMethod}
                  </bdi>,
                  true,
                )}
                {cell(
                  h.amount,
                  <span className="flex flex-col max-sm:items-end">
                    <span className="font-bold">{formatMoney(locale, payment.amountCents)}</span>
                    {payment.coupon && (
                      <span className="text-sm leading-[22px] text-success rtl:leading-6">
                        {couponText(locale, t, payment.coupon)}
                      </span>
                    )}
                  </span>,
                )}
                {cell(
                  h.status,
                  <StatusBadge tone={TONES[payment.status]}>
                    {h.statuses[payment.status === "pending" ? "paid" : payment.status]}
                  </StatusBadge>,
                )}
                {cell(
                  h.receipt,
                  payment.receiptNumber ? (
                    <button
                      type="button"
                      aria-label={fill(h.openLabel, { date })}
                      onClick={() => setReceipt(payment)}
                      className={`inline-flex items-center gap-2 ${TEXT_LINK}`}
                    >
                      <DownloadIcon className="size-5" />
                      {h.open}
                    </button>
                  ) : (
                    <span className="inline-flex min-h-11 items-center text-ink-muted">
                      {h.none}
                    </span>
                  ),
                )}
              </tr>
            );
          })}
        </tbody>
      </ResizableTable>
      <ReceiptDialog id={id} payment={receipt} onClose={() => setReceipt(undefined)} />
    </>
  );
}
