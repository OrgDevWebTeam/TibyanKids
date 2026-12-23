import { Button, StatusBadge } from "@tibyan/ui";
import { DownloadIcon } from "@/features/dashboard/dashboard-icons";
import { formatMoney } from "@/features/subscription/money";
import { longDay, planLabel } from "@/features/subscription/plans";
import { type Payment } from "@/features/subscription/subscription-api";
import { useI18n } from "@/i18n/locale-data";
import { DashboardDialog } from "../dashboard-dialog";
import { DIALOG_TITLE, DIALOG_WIDTH, Rows, couponRows, paidWithText } from "./parts";
import "./receipt.css";

type Props = { id: string; payment?: Payment; onClose: () => void };

/**
 * A payment's receipt (section 12A, Receipt pop-up). Download PDF opens the browser's own print
 * window with the receipt alone on the page, where "Save as PDF" is: no library is needed.
 */
export function ReceiptDialog({ id, payment, onClose }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const r = t.receipts;

  function download() {
    // The browser names the file after the page's title
    const title = document.title;
    document.title = payment?.receiptNumber ?? title;
    window.addEventListener("afterprint", () => (document.title = title), { once: true });
    window.print();
  }

  return (
    <DashboardDialog
      open={payment !== undefined}
      labelledBy={`${id}-receipt`}
      width={`${DIALOG_WIDTH} receipt-print`}
      onEscape={onClose}
    >
      {payment && (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
            <p className="text-lg leading-7 font-extrabold text-primary">{r.merchant}</p>
            {payment.status !== "pending" && (
              <StatusBadge tone={payment.status === "paid" ? "success" : "neutral"}>
                {t.history.statuses[payment.status]}
              </StatusBadge>
            )}
          </div>
          <h2 id={`${id}-receipt`} className={DIALOG_TITLE}>
            {r.one}
          </h2>
          <Rows
            rows={[
              { label: r.number, value: <bdi dir="ltr">{payment.receiptNumber}</bdi> },
              { label: t.history.date, value: longDay(locale, payment.date) },
              { label: t.history.plan, value: planLabel(locale, t, payment.plan) },
              payment.paidWith && {
                label: r.paidWith,
                value: <bdi>{paidWithText(t, payment.paidWith)}</bdi>,
              },
              payment.billedTo && { label: r.billedTo, value: <bdi>{payment.billedTo}</bdi> },
              ...(["name", "registrationNumber", "taxNumber", "address", "email"] as const).map(
                (field) =>
                  payment.seller?.[field] && {
                    label: r.seller[field],
                    value: <bdi>{payment.seller[field]}</bdi>,
                  },
              ),
              ...couponRows(locale, t, payment),
              payment.refundedCents > 0 && {
                label: r.refunded,
                value: formatMoney(locale, payment.refundedCents),
              },
            ]}
          />
          <p className="flex items-baseline justify-between gap-4 border-t border-line px-4 pt-4 leading-6 font-bold text-ink">
            {r.total}
            <span className="text-2xl leading-8 font-extrabold">
              {formatMoney(locale, payment.amountCents)}
            </span>
          </p>
          <div className="receipt-buttons flex flex-col gap-3 sm:flex-row">
            <Button onClick={download}>
              <DownloadIcon className="size-5" />
              {r.download}
            </Button>
            <Button variant="ghost" onClick={onClose}>
              {t.close}
            </Button>
          </div>
        </>
      )}
    </DashboardDialog>
  );
}
