import { AlertBanner, Button } from "@tibyan/ui";
import { useId, useState } from "react";
import { SummaryRow } from "@/features/parent/components/sessions/booking-dialogs";
import { InfoIcon, RotateCcwIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { DANGER_BUTTON, DashboardDialog } from "@/shared/components/dashboard-dialog";

/** What the dialog says of the session. */
export type CancelDetails = {
  teacherName: string;
  /** "Quran · one-to-one"; left out while no subject was chosen. */
  subject?: string;
  /** Who it is for: a child, or the children with a seat. */
  forWhom: string;
  when: string;
  note: string;
};

type Props = {
  /** The session to cancel; none keeps the dialog closed. */
  details?: CancelDetails;
  onCancel: () => Promise<ApiResult<unknown>>;
  /** `cancelled` is true once the API has cancelled it. */
  onClose: (cancelled: boolean) => void;
};

/**
 * Cancel this session? (Figma "Parent Dashboard", 14 · Sessions: Cancel session pop-up and Cancel
 * session failed): 560px, radius/2xl, 24px padding, 20px between its parts; the summary on
 * bg/sunken (Teacher, Subject, For, When), the note with the 15-minute rule, then Cancel session (danger) and Keep session
 * (ghost). When cancelling fails, the error alert and Try again and Close.
 */
export function CancelSession({ details, onCancel, onClose }: Props) {
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  return (
    <DashboardDialog
      open={details !== undefined}
      labelledBy={titleId}
      width="sm:max-w-[560px]"
      onEscape={busy ? undefined : () => onClose(false)}
    >
      {details && (
        <CancelForm
          details={details}
          titleId={titleId}
          busy={busy}
          onBusy={setBusy}
          onCancel={onCancel}
          onClose={onClose}
        />
      )}
    </DashboardDialog>
  );
}

type CancelFormProps = Required<Props> & {
  titleId: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
};

/** In its own component, so it starts afresh every time the dialog opens. */
function CancelForm({ details, titleId, busy, onBusy, onCancel, onClose }: CancelFormProps) {
  const { dict } = useI18n();
  const t = dict.sessions.cancelDialog;
  const [failed, setFailed] = useState(false);
  const rows = [
    { label: t.teacher, value: details.teacherName },
    ...(details.subject ? [{ label: dict.sessions.confirm.subject, value: details.subject }] : []),
    { label: t.child, value: details.forWhom },
    { label: t.when, value: details.when },
  ];

  async function confirm() {
    onBusy(true);
    setFailed(false);
    const result = await onCancel();
    onBusy(false);
    // Not found: already cancelled, on another device.
    if (result.ok || result.error.kind === "not-found") onClose(true);
    else setFailed(true);
  }

  return (
    <div className="flex flex-col gap-5">
      <h2 id={titleId} className="text-lg leading-6 font-bold text-ink rtl:leading-7">
        {t.title}
      </h2>
      {failed && (
        <AlertBanner tone="danger" title={t.failedTitle}>
          {t.failedBody}
        </AlertBanner>
      )}
      <dl className="flex flex-col gap-3 rounded-2xl bg-surface-muted p-4">
        {rows.map((row) => (
          <SummaryRow key={row.label} label={row.label}>
            <bdi>{row.value}</bdi>
          </SummaryRow>
        ))}
      </dl>
      <p className="flex gap-2 text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
        <InfoIcon className="mt-0.5 size-5 shrink-0 text-primary" />
        {details.note}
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
