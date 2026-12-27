import { AlertBanner, Button, EmptyState } from "@tibyan/ui";
import type { AuditPage } from "@/features/admin/api/admin-api";
import { pageList, pageRange } from "@/features/admin/utils/audit-format";
import { ChevronBackIcon, ChevronForwardIcon, LockIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill } from "@/shared/utils/session-format";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { SIZES, type Size, type Params } from "./audit-params";

/** The pages of the list, and how many rows each has. */
export function Pager({
  events,
  params,
  onPage,
  onSize,
}: {
  events: Pick<AuditPage, "pages" | "total"> | null;
  params: Params;
  onPage: (page: number) => void;
  onSize: (size: Size) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const number = (value: number) => formatNumber(locale, value);
  const pages = events?.pages ?? 0;
  const range = events ? pageRange(params.page, params.size, events.total) : null;
  const arrow = `grid size-10 place-items-center rounded-full text-ink hover:bg-surface-muted disabled:text-ink-disabled disabled:hover:bg-transparent ${FOCUS_RING}`;

  return (
    <div className="flex flex-wrap items-center gap-4 border-t border-line px-4 py-3">
      <p className="text-sm leading-5 font-medium text-ink-muted" aria-live="polite">
        {range && events
          ? fill(t.showing, {
              from: number(range.from),
              to: number(range.to),
              total: number(events.total),
            })
          : t.loading}
      </p>
      {events && events.total > params.size && (
        <select
          aria-label={t.perPageLabel}
          value={params.size}
          onChange={(event) => onSize(Number(event.target.value) as Size)}
          className={`h-10 rounded-full border border-line bg-surface px-4 text-sm leading-5 font-bold text-ink ${FOCUS_RING}`}
        >
          {SIZES.map((size) => (
            <option key={size} value={size}>
              {fill(t.perPage, { size: number(size) })}
            </option>
          ))}
        </select>
      )}
      <span className="flex-1" />
      {pages > 1 && (
        <nav aria-label={t.pagesLabel}>
          <ul className="flex items-center gap-1">
            <li>
              <button
                type="button"
                aria-label={t.previous}
                disabled={params.page <= 1}
                onClick={() => onPage(params.page - 1)}
                className={arrow}
              >
                <ChevronBackIcon />
              </button>
            </li>
            {pageList(params.page, pages).map((page, index) =>
              page === "gap" ? (
                <li key={`gap-${index}`} aria-hidden="true" className="px-1 text-ink-muted">
                  {t.gap}
                </li>
              ) : (
                <li key={page}>
                  <button
                    type="button"
                    aria-label={fill(t.page, { page: number(page) })}
                    aria-current={page === params.page ? "page" : undefined}
                    onClick={() => onPage(page)}
                    className={`grid h-10 min-w-10 place-items-center rounded-full px-2 text-sm leading-5 font-bold ${
                      page === params.page
                        ? "bg-secondary text-on-secondary"
                        : "text-ink hover:bg-surface-muted"
                    } ${FOCUS_RING}`}
                  >
                    {number(page)}
                  </button>
                </li>
              ),
            )}
            <li>
              <button
                type="button"
                aria-label={t.next}
                disabled={params.page >= pages}
                onClick={() => onPage(params.page + 1)}
                className={arrow}
              >
                <ChevronForwardIcon />
              </button>
            </li>
          </ul>
        </nav>
      )}
    </div>
  );
}

/** Says that loading failed, with a button to try again. */
export function LoadError({ retry }: { retry: () => void }) {
  const { dict } = useI18n();
  const t = dict.admin.audit;

  return (
    <AlertBanner
      tone="danger"
      title={t.errorTitle}
      action={
        <Button variant="ghost" onClick={retry}>
          {t.retry}
        </Button>
      }
    >
      {t.errorBody}
    </AlertBanner>
  );
}

/** No permission: the API refused the log (only platform admins read it). */
export function NoPermission() {
  const { dict } = useI18n();
  const t = dict.admin.audit;
  return (
    <section className={`${TEACHER_CARD} min-h-[320px] items-center justify-center`}>
      <EmptyState icon={<LockIcon />} title={t.deniedTitle} description={t.deniedBody} />
    </section>
  );
}
