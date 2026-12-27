import { Skeleton } from "@tibyan/ui";
import { ResizableTable } from "@/shared/components/resizable-table";
import type { AuditEvent, AuditPage } from "@/features/admin/api/admin-api";
import { aboutAction } from "@/features/admin/utils/audit-catalog";
import { AuditActor, AuditTarget } from "@/features/admin/components/audit-people";
import { EyeIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import type { Size, Params } from "./audit-params";
import { EventChip, PlanChange, RiskBadge, ResultBadge, when, CELL } from "./audit-badges";
import { Pager } from "./audit-states";

/** The table: one row per event, the page's range and the pagination under it. */
export function EventTable({
  events,
  params,
  onOpen,
  onPage,
  onSize,
}: {
  /** Null while a new page loads: the design's loading rows. */
  events: AuditPage | null;
  params: Params;
  onOpen: (event: AuditEvent) => void;
  onPage: (page: number) => void;
  onSize: (size: Size) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const columns = [
    t.columns.when,
    t.columns.actor,
    t.columns.type,
    t.columns.target,
    t.columns.result,
  ];

  return (
    <section
      aria-busy={events === null}
      className={`${TEACHER_CARD} gap-0 overflow-hidden p-0 lg:p-0`}
    >
      <ResizableTable
        name="audit"
        className="w-full min-w-[860px] border-collapse text-start max-lg:[&_td]:px-2 max-lg:[&_th]:px-2"
      >
        <thead className="bg-surface-muted">
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                scope="col"
                className="px-4 py-3 text-start text-sm leading-5 font-bold text-ink-muted"
              >
                {column}
              </th>
            ))}
            <th scope="col" className="w-16 px-4 py-3">
              <span className="sr-only">{t.view}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {events === null
            ? Array.from({ length: 8 }, (_, index) => (
                <tr key={index} className="border-t border-line">
                  {Array.from({ length: 6 }, (_, cell) => (
                    <td key={cell} className={CELL}>
                      <Skeleton className="h-4 w-full max-w-28" />
                    </td>
                  ))}
                </tr>
              ))
            : events.items.map((event) => {
                const at = when(locale, event.createdAt);
                return (
                  <tr key={event._id} className="border-t border-line">
                    <td className={CELL}>
                      <span className="block text-sm leading-5 font-bold text-ink">{at.day}</span>
                      <span className="block text-sm leading-5 font-medium text-ink-muted">
                        {at.time}
                      </span>
                    </td>
                    <td className={CELL}>
                      <AuditActor event={event} />
                    </td>
                    <td className={CELL}>
                      <div className="flex flex-col items-start gap-1.5">
                        <EventChip action={event.action} />
                        <PlanChange event={event} />
                        {/* Low is the everyday use: a badge on every row would hide the others */}
                        {aboutAction(event.action)?.risk !== "low" && (
                          <RiskBadge action={event.action} />
                        )}
                      </div>
                    </td>
                    <td className={CELL}>
                      <AuditTarget event={event} />
                    </td>
                    <td className={CELL}>
                      <ResultBadge result={event.result} />
                    </td>
                    <td className={`${CELL} text-end`}>
                      <button
                        type="button"
                        aria-label={t.view}
                        onClick={() => onOpen(event)}
                        className={`grid size-10 place-items-center rounded-control text-primary hover:bg-surface-muted ${FOCUS_RING}`}
                      >
                        <EyeIcon className="size-6" />
                      </button>
                    </td>
                  </tr>
                );
              })}
        </tbody>
      </ResizableTable>
      <Pager events={events} params={params} onPage={onPage} onSize={onSize} />
    </section>
  );
}
