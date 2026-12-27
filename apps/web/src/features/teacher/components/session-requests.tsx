import { AlertBanner, Button, TextField } from "@tibyan/ui";
import { useId, useState } from "react";
import { useRevalidator } from "react-router";
import { ClockIcon } from "@/shared/components/dashboard-icons";
import { Avatar } from "@/shared/components/frame-look";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { SessionDialog } from "@/shared/components/session-dialog";
import { fill, isolate, lessonHours, shortDay } from "@/shared/utils/session-format";
import { SubjectTag } from "@/shared/components/subject-tag";
import { DANGER_GHOST } from "@/shared/components/session-card";
import { type Occurrence } from "@/features/teacher/utils/teacher-week";
import {
  type AnswerRequest,
  type TeacherBooking,
  acceptRequest,
  declineRequest,
} from "@/features/teacher/api/bookings-api";
import { plural } from "@/shared/i18n/format";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

// Requests (Reserved sessions): what parents booked and the teacher has not answered yet. Accept
// asks for the session's title and its Google Meet link, and a note for the parent if the teacher
// wants one; Decline frees the time. The parent is told either way.

const MEET_LINK = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
const TITLE_MAX = 100;
const NOTE_MAX = 500;

type T = Dictionary["teacher"]["sessions"]["requests"];

/** Why the answer did not work, in words. */
const problem = (t: T, answer: AnswerRequest) =>
  answer.status === "link-taken" ? t.linkTaken : answer.status === "gone" ? t.gone : t.failed;

/** The parents' requests for a session. */
export function RequestsSection({ requests }: { requests: Occurrence<TeacherBooking>[] }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions.requests;
  const [accepting, setAccepting] = useState<Occurrence<TeacherBooking>>();
  const [declining, setDeclining] = useState<Occurrence<TeacherBooking>>();

  return (
    <section aria-labelledby="requests-heading" className={`${TEACHER_CARD} gap-4`}>
      <div className="flex flex-col gap-1">
        <h2 id="requests-heading" className="leading-6 font-bold text-ink">
          {plural(locale, requests.length, t.title)}
        </h2>
        <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.hint}</p>
      </div>
      <ul className="flex flex-col gap-2">
        {requests.map((request) => {
          const { booking, day } = request;
          const name = booking.child?.name ?? "";
          return (
            <li
              key={booking.id}
              className="flex flex-col gap-3 rounded-card border border-line bg-surface px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
            >
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <Avatar name={name} size="row" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate leading-6 font-bold text-ink">
                    <bdi>{name}</bdi>
                  </span>
                  <span className="flex items-center gap-1 text-sm leading-[22px] font-medium text-ink-muted">
                    <ClockIcon className="size-4 shrink-0" />
                    {fill(t.when, {
                      day: shortDay(locale, day),
                      time: lessonHours(locale, booking.start, booking.end),
                    })}
                  </span>
                  {booking.outsideHours && (
                    <span className="text-sm leading-[22px] font-bold text-ink">
                      {t.outsideHours}
                    </span>
                  )}
                  {booking.subject && (
                    <span className="flex py-1">
                      <SubjectTag subject={booking.subject} />
                    </span>
                  )}
                  {booking.parentNote && (
                    <span className="text-sm leading-[22px] font-medium whitespace-pre-line text-ink">
                      {fill(t.parentNote, { note: isolate(booking.parentNote) })}
                    </span>
                  )}
                  {booking.topic && (
                    <span className="text-sm leading-[22px] font-medium text-ink-muted">
                      {fill(t.parentAsked, { topic: booking.topic })}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button onClick={() => setAccepting(request)}>{t.accept}</Button>
                {/* As tall as Accept, its label on the same line */}
                <button
                  type="button"
                  className={`${DANGER_GHOST} min-h-control pb-1`}
                  onClick={() => setDeclining(request)}
                >
                  {t.decline}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <AcceptDialog request={accepting} onClose={() => setAccepting(undefined)} />
      <DeclineDialog request={declining} onClose={() => setDeclining(undefined)} />
    </section>
  );
}

/** Accepts a request. */
function AcceptDialog({
  request,
  onClose,
}: {
  request?: Occurrence<TeacherBooking>;
  onClose: () => void;
}) {
  const titleId = useId();
  return (
    <SessionDialog
      open={Boolean(request)}
      onClose={onClose}
      labelledBy={titleId}
      width="sm:w-[560px]"
    >
      {request && (
        <AcceptForm
          key={request.booking.id}
          request={request}
          titleId={titleId}
          onClose={onClose}
        />
      )}
    </SessionDialog>
  );
}

/** The meeting link of the accepted session. */
function AcceptForm({
  request: { booking, day },
  titleId,
  onClose,
}: {
  request: Occurrence<TeacherBooking>;
  titleId: string;
  onClose: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions.requests;
  const revalidator = useRevalidator();
  const fieldId = useId();
  // The parent's wish is a good start for the title
  const [title, setTitle] = useState(booking.topic ?? "");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const titleError = tried && !title.trim() ? t.titleRequired : undefined;
  const linkError = tried && !MEET_LINK.test(url.trim()) ? t.linkInvalid : undefined;

  async function accept() {
    setTried(true);
    if (!title.trim() || !MEET_LINK.test(url.trim())) return;
    const session = getSession();
    if (session.status !== "signed-in") return;
    setBusy(true);
    setError(undefined);
    const answer = await acceptRequest(session.token, booking.id, {
      title: title.trim(),
      url: url.trim(),
      note: note.trim() || null,
    });
    setBusy(false);
    if (answer.status !== "done") {
      setError(problem(t, answer));
      return;
    }
    onClose();
    void revalidator.revalidate();
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5 p-6"
      onSubmit={(event) => {
        event.preventDefault();
        void accept();
      }}
    >
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-lg leading-6 font-bold text-ink">
          {t.acceptTitle}
        </h2>
        <p className="text-sm leading-[22px] font-medium text-ink-muted">
          {fill(t.acceptSubtitle, {
            child: booking.child?.name ?? "",
            day: shortDay(locale, day),
            time: lessonHours(locale, booking.start, booking.end),
          })}
        </p>
      </div>
      <TextField
        id={`${fieldId}-title`}
        label={t.titleLabel}
        placeholder={t.titlePlaceholder}
        value={title}
        maxLength={TITLE_MAX}
        disabled={busy}
        error={titleError}
        onChange={(event) => setTitle(event.target.value)}
      />
      <TextField
        id={`${fieldId}-link`}
        label={t.linkLabel}
        hint={t.linkHint}
        placeholder="https://meet.google.com/abc-defg-hij"
        type="url"
        dir="ltr"
        value={url}
        disabled={busy}
        error={linkError}
        onChange={(event) => setUrl(event.target.value)}
      />
      <div className="flex flex-col gap-2">
        <label htmlFor={`${fieldId}-note`} className="leading-6 font-bold text-ink">
          {t.noteLabel} <span className="text-sm font-medium text-ink-muted">{t.optional}</span>
        </label>
        <textarea
          id={`${fieldId}-note`}
          rows={3}
          maxLength={NOTE_MAX}
          placeholder={t.notePlaceholder}
          disabled={busy}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="field-sizing-content min-h-24 resize-none rounded-control border-2 border-[var(--tibyan-border)] bg-surface p-4 leading-6 font-medium text-ink placeholder:text-ink-muted hover:border-control-hover focus:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:bg-surface-muted disabled:text-ink-disabled"
        />
      </div>
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
          {t.cancel}
        </Button>
        <Button type="submit" loading={busy}>
          {busy ? t.accepting : t.acceptAction}
        </Button>
      </div>
    </form>
  );
}

/** Asks before a request is declined. */
function DeclineDialog({
  request,
  onClose,
}: {
  request?: Occurrence<TeacherBooking>;
  onClose: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions.requests;
  const titleId = useId();
  const revalidator = useRevalidator();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  function close() {
    setError(undefined);
    onClose();
  }

  async function decline() {
    const session = getSession();
    if (!request || session.status !== "signed-in") return;
    setBusy(true);
    setError(undefined);
    const answer = await declineRequest(session.token, request.booking.id);
    setBusy(false);
    if (answer.status !== "done") {
      setError(problem(t, answer));
      return;
    }
    close();
    void revalidator.revalidate();
  }

  return (
    <SessionDialog
      open={Boolean(request)}
      onClose={close}
      labelledBy={titleId}
      width="sm:w-[480px]"
    >
      {request && (
        <div className="flex flex-col gap-5 p-6">
          <h2 id={titleId} className="text-lg leading-6 font-bold text-ink">
            {t.declineTitle}
          </h2>
          <p className="leading-6 font-medium text-ink-muted">
            {fill(t.declineBody, {
              child: request.booking.child?.name ?? "",
              day: shortDay(locale, request.day),
              time: lessonHours(locale, request.booking.start, request.booking.end),
            })}
          </p>
          {error && <AlertBanner tone="danger">{error}</AlertBanner>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={close} disabled={busy}>
              {t.keep}
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void decline()}>
              {t.declineAction}
            </Button>
          </div>
        </div>
      )}
    </SessionDialog>
  );
}
