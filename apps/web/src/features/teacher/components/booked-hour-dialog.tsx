import { AlertBanner, Button, Dialog } from "@tibyan/ui";
import { useState } from "react";
import { fill, formatTime, isolate, shortDay } from "@/shared/utils/session-format";
import { nextLessonDay, toMinute, zonedNow } from "@/shared/utils/weekly-time";
import { type TeacherBooking, cancelLesson } from "@/features/teacher/api/bookings-api";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import type { CancelFailure } from "./booked-session-sheet";

export const failureOf = (result: ApiResult<void>): CancelFailure =>
  !result.ok && result.error.code === "too_late" ? "too-late" : "failed";

/**
 * Modal · Booked hour: removing an hour with a weekly lesson cancels the lesson, and the API tells
 * the parent. Keep this hour closes it. If cancelling fails, the lesson stays and the dialog says
 * so (the design has no frame for it); a lesson that is no longer on counts as cancelled.
 */
export function BookedHourDialog({
  booking,
  onClose,
  onCancelled,
}: {
  booking?: TeacherBooking;
  onClose: () => void;
  onCancelled: (booking: TeacherBooking) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<CancelFailure>();
  let body = "";
  if (booking) {
    const day = nextLessonDay(booking, zonedNow(new Date(), booking.timeZone));
    body = fill(t.bookedBody, {
      child: isolate(booking.child?.name ?? ""),
      day: shortDay(locale, day),
      time: formatTime(locale, toMinute(booking.start)),
    });
  }

  async function remove() {
    const session = getSession();
    if (!booking || session.status !== "signed-in" || busy) return;
    setBusy(true);
    setFailed(undefined);
    const result = await cancelLesson(session.token, booking.id);
    setBusy(false);
    if (result.ok || result.error.kind === "not-found") onCancelled(booking);
    else setFailed(failureOf(result));
  }

  return (
    <Dialog
      open={Boolean(booking)}
      onClose={busy ? () => undefined : onClose}
      title={t.bookedTitle}
      closeLabel={t.close}
      actions={
        <>
          <Button
            variant="ghost"
            onClick={() => void remove()}
            disabled={busy}
            aria-busy={busy || undefined}
          >
            {t.removeAndCancel}
          </Button>
          <Button onClick={onClose} disabled={busy}>
            {t.keepHour}
          </Button>
        </>
      }
    >
      <p>{body}</p>
      {failed && (
        <div className="mt-4">
          <AlertBanner tone="danger">
            {failed === "too-late" ? dict.sessions.cancelClosed : t.cancelFailed}
          </AlertBanner>
        </div>
      )}
    </Dialog>
  );
}
