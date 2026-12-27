import { Dialog, Skeleton, StatusBadge } from "@tibyan/ui";
import { ResizableTable } from "@/shared/components/resizable-table";
import type { Charge, ChargePage } from "@/features/admin/api/admin-api";
import { shortId } from "@/features/admin/utils/audit-format";
import { EyeIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import type { Params } from "./audit-params";
import { when } from "./audit-badges";
import { Pager } from "./audit-states";

/** The words and values of a payment. */
function useCharge() {
  const { dict, locale } = useI18n(),
    t = dict.admin.audit;
  const columns = [t.columns.when, t.paidBy, t.plan, t.kind, t.amount, t.state];
  function money(cents: number, currency: string) {
    return Number.isSafeInteger(cents) && /^[A-Z]{3}$/.test(currency)
      ? (cents / 100).toLocaleString(locale, {
          style: "currency",
          currency,
          currencyDisplay: "code",
          minimumFractionDigits: 2,
        })
      : t.unknown;
  }
  function values(row: Charge) {
    const at = when(locale, row.createdAt);
    return [
      at.day + " " + at.time,
      t.unknown,
      row.plan?.name?.[locale] || row.plan?.key || t.unknown,
      t.kinds[row.kind as keyof typeof t.kinds] ?? t.unknown,
      money(row.amountCents, row.currency),
      t.states[row.status as keyof typeof t.states] ?? t.unknown,
    ];
  }
  return { t, columns, values, money };
}
/** The table of the payments. */
export function Charges({
  events,
  params,
  onOpen,
  open,
}: {
  events: ChargePage | null;
  params: Params;
  onOpen: (charge: Charge) => void;
  open: (next: Partial<Params>) => void;
}) {
  const { t, columns, values } = useCharge();
  return (
    <section className={TEACHER_CARD + " min-w-0 overflow-hidden p-0 lg:p-0"}>
      <ResizableTable
        name="charges"
        className="w-full min-w-[760px] text-sm [&_td]:p-3 [&_th]:p-3 [&_th]:text-start"
      >
        <thead className="bg-surface-muted">
          <tr>
            {columns.map((label) => (
              <th key={label}>{label}</th>
            ))}
            <th aria-label={t.detail.readOnlyTag} />
          </tr>
        </thead>
        <tbody>
          {events ? (
            events.items.map((row) => (
              <tr key={row._id}>
                {values(row).map((v, i) => (
                  <td key={columns[i]}>
                    {i === 5 ? (
                      <StatusBadge
                        tone={
                          row.status === "paid"
                            ? "success"
                            : row.status === "failed"
                              ? "danger"
                              : row.status === "pending"
                                ? "warning"
                                : "info"
                        }
                      >
                        {v}
                      </StatusBadge>
                    ) : (
                      v
                    )}
                  </td>
                ))}
                <td>
                  <button
                    aria-label={t.charge + " " + shortId(row._id)}
                    className={FOCUS_RING + " p-2 text-primary"}
                    onClick={() => onOpen(row)}
                  >
                    <EyeIcon className="size-5" />
                  </button>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={7}>
                <Skeleton className="h-52" />
              </td>
            </tr>
          )}
        </tbody>
      </ResizableTable>
      <Pager
        events={events}
        params={params}
        onPage={(page) => open({ page })}
        onSize={(size) => open({ size })}
      />
    </section>
  );
}
/** One payment in full. */
export function ChargeDialog({ charge, close }: { charge: Charge; close: () => void }) {
  const { columns, values, t, money } = useCharge();
  return (
    <Dialog open title={t.payments} closeLabel={t.detail.close} onClose={close}>
      <dl className="grid grid-cols-2 gap-3">
        <dt>{t.charge}</dt>
        <dd className="break-all">{charge._id}</dd>
        {values(charge).map((v, i) => (
          <div className="contents" key={columns[i]}>
            <dt>{columns[i]}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        {charge.refundedCents !== undefined && (
          <>
            <dt>{t.refunded}</dt>
            <dd>{money(charge.refundedCents, charge.currency)}</dd>
          </>
        )}
      </dl>
    </Dialog>
  );
}
