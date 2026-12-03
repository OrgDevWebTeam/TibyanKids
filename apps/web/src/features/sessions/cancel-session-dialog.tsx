import { AlertBanner, Button, Dialog } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { fill, formatTime, isolate, weekdayName } from "./session-format";
import { type Booking } from "./sessions-api";
import { addDays, toMinute, weekdayOf, zonedNow } from "./weekly-time";

type Props = {
  /** The session to cancel; none keeps the dialog closed. */
  booking?: Booking;
  teacherName: string;
  childName: string;
  onCancel: (booking: Booking) => Promise<ApiResult<Booking>>;
  /** `cancelled` is true once the API has cancelled it. */
  onClose: (cancelled: boolean) => void;
};

/**
 * Asks before cancelling a weekly session (PATCH .../bookings/:id/cancel). The design has no
 * cancel yet, so this is the design system's modal (Feedback/Modal) with our own words, until the
 * designer draws it.
 */
export function CancelSessionDialog({ booking, teacherName, childName, onCancel, onClose }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.sessions.cancelDialog;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setBusy(false);
    setFailed(false);
  }, [booking?.id]);

  let body = "";
  if (booking) {
    const now = zonedNow(new Date(), booking.timeZone);
    // Any day with the lesson's weekday names it.
    const day = addDays(now.today, (booking.weekday - weekdayOf(now.today) + 7) % 7);
    body = fill(t.body, {
      child: isolate(childName),
      teacher: isolate(teacherName),
      weekday: weekdayName(locale, day),
      time: formatTime(locale, toMinute(booking.start)),
    });
  }

  async function confirm() {
    if (!booking) return;
    setBusy(true);
    setFailed(false);
    const result = await onCancel(booking);
    setBusy(false);
    if (result.ok || result.error.kind === "not-found") onClose(true);
    else setFailed(true);
  }

  return (
    <Dialog
      open={booking !== undefined}
      onClose={() => onClose(false)}
      title={t.title}
      closeLabel={dict.sessions.pick.close}
      actions={
        <>
          <Button variant="ghost" onClick={() => onClose(false)} disabled={busy}>
            {t.keep}
          </Button>
          <Button variant="danger" onClick={() => void confirm()} loading={busy}>
            {busy ? t.cancelling : t.confirm}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p>{body}</p>
        {failed && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
      </div>
    </Dialog>
  );
}
