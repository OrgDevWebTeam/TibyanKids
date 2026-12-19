import { AlertBanner, Button, TextField, buttonClasses } from "@tibyan/ui";
import { useId, useState } from "react";
import { Link, useRevalidator } from "react-router";
import { CalendarIcon, ClockIcon, UsersIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { fill, lessonHours, longDay } from "@/features/sessions/session-format";
import { meetText, toMeetUrl } from "@/features/sessions/usual-hours";
import {
  type PastGroupSession,
  type TeacherGroupSession,
  saveGroupLink,
} from "@/features/teacher/group-api";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { Sheet, SheetFact } from "./availability-parts";
import { groupTimes } from "./group-sessions";
import { UPLOAD_PAGE } from "./recording-due";
import { StatusChip, lessonState } from "./session-parts";

// Availability · a group session's hour opens this sheet, as a booked hour opens the booked
// session's: its Google Meet link and Cancel session until it ends, then its recording.

const DOT = "·";

/** A group session on the grid: one ahead, or one that is over. */
export type GridGroup = TeacherGroupSession | PastGroupSession;

/** Whether the parents still wait for the recording of a session that is over. */
export const needsRecording = (session: GridGroup) =>
  "needsRecording" in session
    ? session.needsRecording
    : // It ended while the page was open
      session.seatsLeft < session.seats;

export function GroupSessionSheet({
  session,
  timeZone,
  zone,
  onClose,
  onSaved,
  onCancel,
}: {
  session?: GridGroup;
  timeZone: string;
  /** "Amman (GMT+3)", after the hour on the side sheet. */
  zone: string;
  onClose: () => void;
  onSaved: () => void;
  onCancel: (session: GridGroup) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability;
  const groups = dict.teacher.sessions.group;
  const state = session && lessonState(session.startsAt, session.endsAt);
  const times = session && groupTimes(session, timeZone);
  return (
    <Sheet open={Boolean(session)} onClose={onClose} title={t.group.name} closeLabel={t.close}>
      {session && state && times && (
        <>
          <div className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className="grid size-12 shrink-0 place-items-center rounded-full bg-info-tint text-info"
            >
              <UsersIcon className="size-6" />
            </span>
            <div className="flex min-w-0 flex-col items-start gap-1">
              <p className="text-2xl leading-8 font-bold text-ink">
                <bdi>{session.title}</bdi>
              </p>
              <StatusChip state={state} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-1">
            <SheetFact
              icon={<CalendarIcon className="size-5" />}
              label={t.sheet.date}
              value={longDay(locale, times.day)}
            />
            <SheetFact
              icon={<ClockIcon className="size-5" />}
              label={t.sheet.hour}
              value={
                <>
                  {lessonHours(locale, times.start, times.end)}
                  <span className="hidden md:inline">{[" ", DOT, " ", zone].join("")}</span>
                </>
              }
            />
            <SheetFact
              icon={<UsersIcon className="size-5" />}
              label={groups.students}
              value={fill(groups.taken, {
                taken: String(session.seats - session.seatsLeft),
                seats: String(session.seats),
              })}
            />
          </div>
          {state === "ended" ? (
            <Recording session={session} />
          ) : (
            <>
              <LinkForm key={session.id} session={session} onSaved={onSaved} />
              <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.group.body}</p>
            </>
          )}
          {state === "upcoming" && (
            <div className="border-t border-line pt-4 text-center">
              <button
                type="button"
                onClick={() => onCancel(session)}
                className={`min-h-control rounded-control px-4 leading-6 font-bold text-danger hover:bg-background ${FOCUS_RING}`}
              >
                {t.sheet.cancel}
              </button>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}

/** The session's Google Meet link: required, and can be changed until it ends. */
function LinkForm({ session, onSaved }: { session: GridGroup; onSaved: () => void }) {
  const { dict } = useI18n();
  const t = dict.teacher.availability.sheet;
  const id = useId();
  const revalidator = useRevalidator();
  const [text, setText] = useState(session.meetingUrl ? meetText(session.meetingUrl) : "");
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save() {
    const signedIn = getSession();
    if (signedIn.status !== "signed-in" || busy) return;
    const url = toMeetUrl(text);
    if (!url) {
      setProblem(t.notMeet);
      document.getElementById(id)?.focus();
      return;
    }
    setBusy(true);
    setProblem(undefined);
    const answer = await saveGroupLink(signedIn.token, session.id, url);
    setBusy(false);
    if (answer === "done") {
      onSaved();
      void revalidator.revalidate();
    } else if (answer === "link-taken") setProblem(t.taken);
    else setProblem(answer === "gone" ? dict.teacher.sessions.group.gone : t.failed);
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      className="flex flex-col gap-4"
    >
      <TextField
        id={id}
        label={t.link}
        dir="ltr"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        placeholder={t.placeholder}
        hint={t.example}
        error={problem}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setProblem(undefined);
        }}
      />
      <Button type="submit" fullWidth loading={busy}>
        {session.meetingUrl ? t.saveChanges : t.saveLink}
      </Button>
    </form>
  );
}

/** Over: the recording is uploaded on the session's own page. */
function Recording({ session }: { session: GridGroup }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions.group;
  const needed = needsRecording(session);
  const uploaded = "recording" in session && session.recording !== null;
  if (!needed && !uploaded) return <AlertBanner tone="info">{t.nobody}</AlertBanner>;
  return (
    <>
      <AlertBanner
        tone={needed ? "warning" : "success"}
        title={needed ? t.needsChip : t.uploadedChip}
      >
        {needed && t.neededBody}
      </AlertBanner>
      <Link
        to={`/${locale}${UPLOAD_PAGE}`}
        state={{ groupSessionId: session.id }}
        className={buttonClasses(needed ? "primary" : "secondary")}
      >
        {needed ? t.uploadRecording : t.openRecording}
      </Link>
    </>
  );
}
