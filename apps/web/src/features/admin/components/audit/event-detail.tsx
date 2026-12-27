import { Button } from "@tibyan/ui";
import { type ReactNode, useEffect, useRef } from "react";
import type { AuditEvent } from "@/features/admin/api/admin-api";
import { aboutAction } from "@/features/admin/utils/audit-catalog";
import { planChange } from "@/features/admin/utils/audit-change";
import { AuditActor, AuditTarget } from "@/features/admin/components/audit-people";
import { CloseIcon, DownloadIcon, LockIcon, SearchIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { fill } from "@/shared/utils/session-format";
import { useI18n } from "@/shared/i18n/locale-data";
import { EventChip, PlanChange, RiskBadge, ResultBadge, when, useRoleName } from "./audit-badges";

/** One event in full. */
export function EventDetail({
  event,
  onClose,
  single,
  search,
}: {
  event: AuditEvent;
  onClose: () => void;
  single: () => void;
  /** Shows everything the log has with this id. */
  search: (id: string) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const d = t.detail;
  const roleName = useRoleName();
  const about = aboutAction(event.action);
  const ref = useRef<HTMLDialogElement>(null);
  const at = when(locale, event.createdAt);
  const meta = event.meta ?? {};

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // [label, value, shown in a tinted box like the design's "Change"]
  const rows: [string, ReactNode, boolean?][] = [
    [d.when, `${at.day}${locale === "ar" ? "،" : ","} ${at.time} (${at.zone})`],
    [d.actor, <AuditActor key="actor" event={event} />],
    [d.target, <AuditTarget key="target" event={event} />],
  ];
  if (about) rows.push([d.category, t.categories[about.category]]);
  if (meta.fromRole && meta.toRole) {
    rows.push([
      d.change,
      fill(d.roleChange, { from: roleName(meta.fromRole), to: roleName(meta.toRole) }),
      true,
    ]);
  }
  if (meta.reason)
    rows.push([
      d.reason,
      <bdi key="reason">
        {(dict.accessReasons as Record<string, string>)[meta.reason] ??
          (t.codes as Record<string, string>)[meta.reason] ??
          meta.reason}
      </bdi>,
    ]);
  const setting = (dict.admin.settings.labels as Record<string, string>)[meta.field ?? ""];
  const plan = planChange(event, dict);
  if (plan) rows.push([d.change, <PlanChange key="plan" event={event} />, true]);
  else if (meta.field) rows.push([d.field, <bdi key="field">{setting ?? meta.field}</bdi>]);
  if (plan) {
    // Said above, in words
  } else if (meta.oldValue !== undefined && meta.newValue !== undefined)
    rows.push([
      d.change,
      <span key="values">
        <bdi>{meta.oldValue}</bdi> {locale === "ar" ? "←" : "→"} <bdi>{meta.newValue}</bdi>
      </span>,
      true,
    ]);
  else if (meta.newValue) rows.push([d.value, <bdi key="value">{meta.newValue}</bdi>]);
  if (meta.route)
    rows.push([
      d.route,
      <bdi key="route" dir="ltr">
        {meta.route}
      </bdi>,
    ]);
  if (meta.date) rows.push([d.date, <bdi key="date">{meta.date}</bdi>]);
  if (meta.teacherId) rows.push([d.teacher, <bdi key="teacher">{meta.teacherId}</bdi>]);
  if (meta.method)
    rows.push([d.confirmed, (d.methods as Record<string, string>)[meta.method] ?? meta.method]);
  if (meta.requestId) rows.push([d.request, <bdi key="request">{meta.requestId}</bdi>]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="audit-event-title"
      onClose={onClose}
      className="my-0 ms-auto me-0 h-dvh max-h-none w-full max-w-[480px] border-0 bg-surface p-0 text-ink shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent)] backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]"
    >
      <div className="flex flex-col gap-6 p-6">
        <div className="flex items-start gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <h2 id="audit-event-title" className="text-2xl leading-8 font-bold">
              {(t.actions as Record<string, string>)[event.action] ?? event.action}
            </h2>
            <p className="text-sm break-all text-ink-muted">
              {d.eventId} <bdi>{event._id}</bdi>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <EventChip action={event.action} />
              <RiskBadge action={event.action} />
              <ResultBadge result={event.result} />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-0.5 text-caption font-medium text-ink-muted">
                <LockIcon className="size-3.5 shrink-0" />
                {d.readOnlyTag}
              </span>
            </div>
          </div>
          <button
            type="button"
            aria-label={d.close}
            onClick={() => ref.current?.close()}
            className={`grid size-10 shrink-0 place-items-center rounded-control text-ink-muted hover:bg-surface-muted ${FOCUS_RING}`}
          >
            <CloseIcon className="size-5" />
          </button>
        </div>
        <dl className="flex flex-col gap-4">
          {rows.map(([term, value, box]) => (
            <div
              key={term}
              className={`flex flex-col gap-1 ${box ? "rounded-control bg-secondary/60 p-4" : ""}`}
            >
              <dt className="text-sm leading-5 font-medium text-ink-muted">{term}</dt>
              <dd className="leading-6 font-bold break-all text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="flex items-center gap-2 rounded-control bg-info-tint px-4 py-3 text-sm leading-[22px] font-medium text-info">
          <LockIcon className="size-4 shrink-0" />
          {d.readOnly}
        </p>
        <p className="text-sm text-ink-muted">{t.noEvidence}</p>
        {event.actorId && (
          <Button variant="secondary" onClick={() => search(event.actorId!)}>
            <SearchIcon className="size-4" />
            {d.byActor}
          </Button>
        )}
        {event.targetId && event.targetId !== event.actorId && (
          <Button variant="secondary" onClick={() => search(event.targetId!)}>
            <SearchIcon className="size-4" />
            {d.onTarget}
          </Button>
        )}
        <Button variant="secondary" onClick={single}>
          <DownloadIcon className="size-4" />
          {t.single}
        </Button>
      </div>
    </dialog>
  );
}
