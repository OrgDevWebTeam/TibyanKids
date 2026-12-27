import { Skeleton } from "@tibyan/ui";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList, pageRange } from "@/features/admin/utils/audit-format";
import type { AccountPage, AccountRow } from "@/features/admin/utils/subscriptions";
import { ChevronBackIcon, ChevronForwardIcon } from "@/shared/components/dashboard-icons";
import { formatNumber } from "@/shared/i18n/format";
import { size, gap, card, tool, useText } from "./subscription-look";
import { Account } from "./subscription-account";

/** The table of the subscriptions. */
export function Accounts({
  data,
  page,
  turn,
  manage,
}: {
  /** undefined while it loads, null when it failed: then only the header is left. */
  data: AccountPage | null | undefined;
  page: number;
  turn: (page: number) => void;
  manage: (row: AccountRow) => void;
}) {
  const { t, admin, locale } = useText();
  const n = (value: number) => formatNumber(locale, value);
  const range = pageRange(page, size, data?.total ?? 0);
  return (
    <section className={card + " overflow-hidden text-sm"} aria-busy={data === undefined}>
      <ResizableTable
        name="subscriptions"
        className="w-full min-w-[1080px] max-lg:text-xs [&_td]:px-2 [&_td]:py-3 lg:[&_td]:px-4 [&_th]:px-2 [&_th]:py-3 [&_th]:text-start lg:[&_th]:px-4"
      >
        <caption className="sr-only">{admin.pages.subscriptions}</caption>
        <thead className="bg-surface-muted text-xs text-ink-muted">
          <tr>
            {[t.id, t.name, t.type, t.started, t.pays, t.paidBy, t.receipt, t.manage.column].map(
              (label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {data === undefined &&
            Array.from({ length: size }, (_, i) => (
              <tr key={i}>
                {Array.from({ length: 8 }, (_, cell) => (
                  <td key={cell}>
                    <Skeleton className="h-6 w-full motion-reduce:animate-none" />
                  </td>
                ))}
              </tr>
            ))}
          {data?.items.map((row) => (
            <Account
              key={row.id}
              row={row}
              timeZone={data.timeZone}
              names={data.names}
              manage={manage}
            />
          ))}
        </tbody>
      </ResizableTable>
      {data === undefined ? (
        <p role="status" className="p-4 text-ink-muted">
          {t.loading}
        </p>
      ) : (
        data && (
          <nav
            aria-label={admin.audit.pagesLabel}
            className="flex flex-wrap items-center gap-1 p-3"
          >
            <span className="me-auto text-ink-muted">
              {admin.reports.showing} <bdi>{[n(range.from), n(range.to)].join("–")}</bdi>{" "}
              {admin.reports.of} {n(data.total)}
            </span>
            <button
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
                  className={tool}
                  aria-current={item === page ? "page" : undefined}
                  onClick={() => turn(item)}
                >
                  {n(item)}
                </button>
              ),
            )}
            <button
              className={tool}
              disabled={page >= data.pages}
              aria-label={admin.audit.next}
              onClick={() => turn(page + 1)}
            >
              <ChevronForwardIcon className="size-4" />
            </button>
          </nav>
        )
      )}
    </section>
  );
}
