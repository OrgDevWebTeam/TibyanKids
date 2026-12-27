import { Button, Dialog, TextField } from "@tibyan/ui";
import { useId, useState } from "react";
import { CalendarIcon, ClockIcon } from "@/shared/components/dashboard-icons";
import {
  fill,
  formatTime,
  isolate,
  lessonHours,
  longDay,
  shortDay,
} from "@/shared/utils/session-format";
import { dayAsDate, toMinute } from "@/shared/utils/weekly-time";
import { meetText, toMeetUrl } from "@/features/teacher/utils/usual-hours";
import { type TeacherBooking, saveMeetingLink } from "@/features/teacher/api/bookings-api";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { CancelButton } from "./cancel-button";
import { type OpenLesson, Sheet, SheetFact } from "./availability-parts";

const DOT = "·";

/**
 * The booked session sheet: who booked, when, the Google Meet link (Save link, or Save changes once
 * there is one) and Cancel session. A link must be a Google Meet one; the API also refuses a link
 * another lesson uses.
 */
export function BookedSessionSheet({
  lesson,
  zone,
  onClose,
  onSaved,
  onCancel,
}: {
  lesson?: OpenLesson;
  /** "Amman (GMT+3)", after the hour on the side sheet. */
  zone: string;
  onClose: () => void;
  onSaved: (booking: TeacherBooking, meetingUrl: string) => void;
  onCancel: (lesson: OpenLesson) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability;
  const id = useId();
  const saved = lesson?.booking.meetingUrl ?? null;
  const [text, setText] = useState(saved ? meetText(saved) : "");
  const [problem, setProblem] = useState<"notMeet" | "taken" | "failed">();
  const [busy, setBusy] = useState(false);
  const child = isolate(lesson?.booking.child?.name ?? "");
  const initial = (lesson?.booking.child?.name ?? "").trim().charAt(0).toUpperCase();

  async function save() {
    const session = getSession();
    if (!lesson || session.status !== "signed-in" || busy) return;
    const url = toMeetUrl(text);
    if (!url) {
      setProblem("notMeet");
      document.getElementById(`${id}-link`)?.focus();
      return;
    }
    setBusy(true);
    setProblem(undefined);
    const result = await saveMeetingLink(session.token, lesson.booking.id, url);
    setBusy(false);
    if (result.status === "saved") onSaved(lesson.booking, result.meetingUrl ?? url);
    else setProblem(result.status);
  }

  const zoneAfter = [" ", DOT, " ", zone].join("");
  let day = "";
  let shortDate = "";
  let hours = "";
  if (lesson) {
    day = longDay(locale, lesson.day);
    // The phone's sheet writes the day short: "Mon 7 Dec 2026".
    const year = formatDate(locale, dayAsDate(lesson.day), { timeZone: "UTC", year: "numeric" });
    shortDate = [shortDay(locale, lesson.day), year].join(" ");
    hours = lessonHours(locale, lesson.booking.start, lesson.booking.end);
  }

  return (
    <Sheet open={Boolean(lesson)} onClose={onClose} title={t.sheet.title} closeLabel={t.close}>
      <div className="flex items-center gap-4">
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary text-xl font-bold text-on-secondary"
        >
          {initial}
        </span>
        <div className="flex min-w-0 flex-col">
          <p className="text-2xl leading-8 font-bold text-ink">
            <bdi>{lesson?.booking.child?.name}</bdi>
          </p>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {fill(t.sheet.bookedBy, { child })}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-1">
        <SheetFact
          icon={<CalendarIcon className="size-5" />}
          label={t.sheet.date}
          value={
            <>
              <span className="md:hidden">{shortDate}</span>
              <span className="hidden md:inline">{day}</span>
            </>
          }
        />
        <SheetFact
          icon={<ClockIcon className="size-5" />}
          label={t.sheet.hour}
          value={
            <>
              {hours}
              <span className="hidden md:inline">{zoneAfter}</span>
            </>
          }
        />
      </div>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        className="flex flex-col gap-4"
      >
        <TextField
          id={`${id}-link`}
          label={t.sheet.link}
          dir="ltr"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder={t.sheet.placeholder}
          hint={t.sheet.example}
          error={problem ? t.sheet[problem] : undefined}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setProblem(undefined);
          }}
        />
        <Button type="submit" fullWidth loading={busy}>
          {saved ? t.sheet.saveChanges : t.sheet.saveLink}
        </Button>
      </form>
      <div className="border-t border-line pt-4">
        <CancelButton
          startsAt={lesson?.booking.nextLesson?.startsAt}
          label={t.sheet.cancel}
          onClick={() => lesson && onCancel(lesson)}
        />
      </div>
    </Sheet>
  );
}

/** Why a lesson was not cancelled: in its last 15 minutes, or anything else. */
export type CancelFailure = "too-late" | "failed";

/** Modal · Cancel session: the teacher cancels from the sheet; the API tells the parent. */
export function CancelSessionDialog({
  lesson,
  busy,
  failed,
  onKeep,
  onCancel,
}: {
  lesson?: OpenLesson;
  busy: boolean;
  failed?: CancelFailure;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability;
  let body = "";
  if (lesson) {
    body = fill(t.sheet.confirmBody, {
      child: isolate(lesson.booking.child?.name ?? ""),
      day: shortDay(locale, lesson.day),
      time: formatTime(locale, toMinute(lesson.booking.start)),
    });
  }
  return (
    <Dialog
      open={Boolean(lesson)}
      onClose={busy ? () => undefined : onKeep}
      title={t.sheet.confirmTitle}
      closeLabel={t.close}
      actions={
        <>
          <Button
            variant="ghost"
            onClick={onCancel}
            disabled={busy}
            aria-busy={busy || undefined}
            // The design's Cancel session is red, not the ghost button's purple.
            className="text-danger!"
          >
            {t.sheet.cancel}
          </Button>
          <Button onClick={onKeep} disabled={busy}>
            {t.sheet.keep}
          </Button>
        </>
      }
    >
      <p>{body}</p>
      {failed && (
        <p role="alert" className="mt-4 font-medium text-danger">
          {failed === "too-late" ? dict.sessions.cancelClosed : t.cancelFailed}
        </p>
      )}
    </Dialog>
  );
}
