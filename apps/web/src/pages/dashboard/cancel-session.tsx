import { AlertBanner, Button } from "@tibyan/ui";
import { useId, useState } from "react";
import { InfoIcon, RotateCcwIcon } from "@/features/dashboard/dashboard-icons";
import { type UpcomingLesson } from "@/features/sessions/family-sessions";
import { fill, formatTimeRange, isolate, shortDay } from "@/features/sessions/session-format";
import { type Booking } from "@/features/sessions/sessions-api";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { DANGER_BUTTON, DashboardDialog } from "./dashboard-dialog";

type Props = {
  /** The lesson to cancel; none keeps the dialog closed. */
  lesson?: UpcomingLesson;
  teacherName: string;
  childName: string;
  onCancel: (booking: Booking) => Promise<ApiResult<Booking>>;
  /** `cancelled` is true once the API has cancelled it. */
  onClose: (cancelled: boolean) => void;
};

/**
 * Cancel this session? (Figma "Parent Dashboard", 14 · Sessions: Cancel session pop-up and Cancel
 * session failed): 560px, radius/2xl, 24px padding, 20px between its parts; the summary on
 * bg/sunken (Teacher, For, When), the 24-hour note, then Cancel session (danger) and Keep session
 * (ghost). When cancelling fails, the error alert and Try again and Close. PATCH
 * .../bookings/:id/cancel stops the weekly lesson.
 */
export function CancelSession({ lesson, teacherName, childName, onCancel, onClose }: Props) {
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  return (
    <DashboardDialog
      open={lesson !== undefined}
      labelledBy={titleId}
      width="sm:max-w-[560px]"
      onEscape={busy ? undefined : () => onClose(false)}
    >
      {lesson && (
        <CancelForm
          lesson={lesson}
          titleId={titleId}
          teacherName={teacherName}
          childName={childName}
          busy={busy}
          onBusy={setBusy}
          onCancel={onCancel}
          onClose={onClose}
        />
      )}
    </DashboardDialog>
  );
}

type CancelFormProps = Required<Omit<Props, "lesson">> & {
  lesson: UpcomingLesson;
  titleId: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
};

/** In its own component, so it starts afresh every time the dialog opens. */
function CancelForm({
  lesson,
  titleId,
  teacherName,
  childName,
  busy,
  onBusy,
  onCancel,
  onClose,
}: CancelFormProps) {
  const { dict, locale } = useI18n();
  const t = dict.sessions.cancelDialog;
  const [failed, setFailed] = useState(false);
  const { booking, day } = lesson;
  const rows = [
    { label: t.teacher, value: teacherName },
    { label: t.child, value: childName },
    {
      label: t.when,
      value: fill(t.whenValue, {
        day: shortDay(locale, day),
        time: formatTimeRange(locale, booking.start, booking.end),
      }),
    },
  ];

  async function confirm() {
    onBusy(true);
    setFailed(false);
    const result = await onCancel(booking);
    onBusy(false);
    // Not found: already cancelled, on another device.
    if (result.ok || result.error.kind === "not-found") onClose(true);
    else setFailed(true);
  }

  return (
    <div className="flex flex-col gap-5">
      <h2 id={titleId} className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
        {t.title}
      </h2>
      {failed && (
        <AlertBanner tone="danger" title={t.failedTitle}>
          {t.failedBody}
        </AlertBanner>
      )}
      <dl className="flex flex-col gap-3 rounded-2xl bg-surface-muted p-4">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-4">
            <dt className="text-sm leading-[22px] font-medium text-ink-muted">{row.label}</dt>
            <dd className="text-sm leading-[22px] font-bold text-ink">
              <bdi>{row.value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      <p className="flex gap-2 text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
        <InfoIcon className="mt-0.5 size-5 shrink-0 text-primary" />
        {fill(t.note, { teacher: isolate(teacherName), child: isolate(childName) })}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => void confirm()}
          disabled={busy}
          aria-busy={busy || undefined}
          className={DANGER_BUTTON}
        >
          {busy ? (
            <span
              aria-hidden="true"
              className="size-5 animate-spin rounded-full border-2 border-current border-e-transparent"
            />
          ) : (
            failed && <RotateCcwIcon className="size-5" />
          )}
          {failed ? t.tryAgain : t.confirm}
        </button>
        <Button variant="ghost" onClick={() => onClose(false)} disabled={busy}>
          {failed ? t.close : t.keep}
        </Button>
      </div>
    </div>
  );
}
