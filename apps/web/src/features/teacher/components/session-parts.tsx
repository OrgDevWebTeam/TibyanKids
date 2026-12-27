import { type ReactNode, useState } from "react";
import { AlertBanner, Button, TextField, buttonClasses } from "@tibyan/ui";
import {
  BookOpenIcon,
  CircleCheckIcon,
  MessageCircleIcon,
  MicIcon,
  TrashIcon,
  UserIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { VideoIcon } from "@/shared/components/session-icons";
import { fill, formatTime, isolate, shortDay } from "@/shared/utils/session-format";
import { toMinute, zonedNow } from "@/shared/utils/weekly-time";
import { type Locale } from "@/shared/i18n/config";
import {
  type JoinResult,
  saveLessonTitle,
  deleteLessonNote,
  saveLessonNote,
} from "@/features/teacher/api/lesson-api";
import {
  type LessonNote,
  type SessionRecording,
  type Subject,
} from "@/features/teacher/api/teacher-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

// The parts of Reserved sessions (Figma "tibyan v2", Teacher section 3) that the lists and the
// session's page share: the status, Join, the title and the note to the parent.

/** Before the session, while it is on (Live now), or after it. */
export type LessonState = "upcoming" | "live" | "ended";

export function lessonState(startsAt: string, endsAt: string, now = new Date()): LessonState {
  if (now < new Date(startsAt)) return "upcoming";
  return now < new Date(endsAt) ? "live" : "ended";
}

const CHIP = "rounded-full px-3 py-0.5 text-sm leading-[22px] font-bold whitespace-nowrap";

/** Status · Upcoming, Live now or Session ended. */
export function StatusChip({ state }: { state: LessonState }) {
  const t = useI18n().dict.teacher.sessions;
  const label = { upcoming: t.upcomingTag, live: t.liveTag, ended: t.endedTag }[state];
  const tone =
    state === "ended" ? "bg-surface-muted text-ink-muted" : "bg-secondary text-on-secondary";
  return <span className={`${CHIP} ${tone}`}>{label}</span>;
}

/** A line of the session: a round icon, a small label and the value under it. */
export function Detail({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-on-secondary"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <dt className="text-sm leading-6 font-medium text-ink-muted">{label}</dt>
        <dd className="leading-6 font-bold text-ink">{children}</dd>
      </div>
    </div>
  );
}

/**
 * Join session: pressable while the session is on. The link is asked for only when pressed (the
 * API writes the join down), in a tab opened at once so the browser does not block it.
 */
export function JoinBlock({
  join: askRoom,
  start,
  state,
  noLink,
}: {
  /** Asks the API for the session's room. */
  join: (token: string) => Promise<JoinResult>;
  /** "HH:MM", in the family time zone. */
  start: string;
  state: LessonState;
  /** What to say when the session has no link yet; by default, to add it in Availability. */
  noLink?: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const time = formatTime(locale, toMinute(start));

  const join = async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    const tab = window.open("", "_blank");
    setBusy(true);
    setProblem(undefined);
    const result = await askRoom(session.token);
    setBusy(false);
    if (result.status === "open" && tab) {
      tab.opener = null;
      tab.location.href = result.url;
      return;
    }
    tab?.close();
    if (result.status === "open") window.location.assign(result.url);
    else setProblem(result.status === "no_link" ? (noLink ?? t.noLink) : t.joinFailed);
  };

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="primary"
        fullWidth
        disabled={state !== "live" || busy}
        onClick={() => void join()}
      >
        {t.join}
      </Button>
      <p className="text-center text-sm leading-[22px] font-medium text-ink-muted">
        {fill(state === "live" ? t.startedAt : t.opensAt, { time })}
      </p>
      {problem && <AlertBanner tone="danger">{problem}</AlertBanner>}
    </div>
  );
}

/** Who set the session's title: the parent when booking, the teacher, or nobody yet. */
export type TitleSource = "parent" | "you" | "none";

function SourceChip({ source }: { source: TitleSource }) {
  const t = useI18n().dict.teacher.sessions;
  if (source === "parent") {
    return <span className={`${CHIP} bg-info-tint text-info`}>{t.setByParent}</span>;
  }
  if (source === "you") {
    return <span className={`${CHIP} bg-secondary text-on-secondary`}>{t.setByYou}</span>;
  }
  return <span className={`${CHIP} bg-warning-tint text-warning`}>{t.needsTitle}</span>;
}

/** What the parent wrote for the teacher when booking. */
export function ParentNoteDetail({ note }: { note: string }) {
  const t = useI18n().dict.teacher.sessions;
  return (
    <Detail icon={<UserIcon className="size-5" />} label={t.parentNote}>
      <p dir="auto" className="whitespace-pre-line">
        {note}
      </p>
    </Detail>
  );
}

/** The session's subject: Quran in purple, Arabic in yellow, as in the design. */
function SubjectChip({ subject }: { subject: Subject }) {
  const names = useI18n().dict.sessions.subjects;
  const tone = subject === "quran" ? "bg-secondary text-on-secondary" : "bg-warning-tint text-ink";
  return <span className={`${CHIP} ${tone}`}>{names[subject]}</span>;
}

/**
 * Session title: who set it, the title, and Edit title. With no title yet the form is open, with
 * the hint that the parent left it to the teacher. `lesson` is given only where it can change.
 */
export function TitleDetail({
  title,
  subject = null,
  source,
  hint,
  childName,
  lesson,
  onSaved,
}: {
  title: string | null;
  subject?: Subject | null;
  source: TitleSource | null;
  /** What to set the title from: the child's level and biggest gap, when known. */
  hint?: string;
  childName: string;
  lesson?: { bookingId: string; date: string };
  onSaved?: (title: string) => void;
}) {
  const t = useI18n().dict.teacher.sessions;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title ?? "");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = lesson && (editing || !title);

  const save = async () => {
    const session = getSession();
    const value = draft.trim();
    if (session.status !== "signed-in" || !lesson || !value) return;
    setBusy(true);
    setFailed(false);
    const result = await saveLessonTitle(session.token, lesson.bookingId, lesson.date, value);
    setBusy(false);
    if (!result.ok) return setFailed(true);
    setEditing(false);
    onSaved?.(result.data);
  };

  return (
    <Detail icon={<BookOpenIcon className="size-5" />} label={t.sessionTitle}>
      <div className="flex flex-col gap-2 pt-1">
        {(subject || source) && (
          <div className="flex flex-wrap gap-2">
            {subject && <SubjectChip subject={subject} />}
            {source && <SourceChip source={source} />}
          </div>
        )}
        {title && !open && <p dir="auto">{title}</p>}
        {!title && lesson && (
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {[t.titleHint, hint].filter(Boolean).join(" ")}
          </p>
        )}
        {lesson && !open && (
          <button
            type="button"
            onClick={() => {
              setDraft(title ?? "");
              setEditing(true);
            }}
            className={`self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 ${FOCUS_RING}`}
          >
            {t.editTitle}
          </button>
        )}
        {open && (
          <form
            className="flex flex-col gap-3 font-medium"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <TextField
              id="session-title"
              label={t.titleLabel}
              placeholder={t.titlePlaceholder}
              hint={fill(t.titleHelp, { name: isolate(childName) })}
              maxLength={100}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            {failed && <AlertBanner tone="danger">{t.titleFailed}</AlertBanner>}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" variant="primary" disabled={busy || !draft.trim()}>
                {t.saveTitle}
              </Button>
              {title && (
                <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                  {t.cancel}
                </Button>
              )}
            </div>
          </form>
        )}
      </div>
    </Detail>
  );
}

/** Session summary: the status, then the note and the recording after the session. */
export function SummaryCard({
  state,
  note,
  recording = null,
  card,
  children,
}: {
  state: LessonState;
  note: LessonNote | null;
  recording?: SessionRecording | null;
  card: string;
  children?: ReactNode;
}) {
  const t = useI18n().dict.teacher.sessions;
  const ended = state === "ended";
  return (
    <section aria-labelledby="session-summary" className={card}>
      <h2 id="session-summary" className="leading-6 font-bold text-ink">
        {t.summary}
      </h2>
      <div className="flex items-center gap-3 border-b border-line pb-4">
        <span className="flex-1 text-sm leading-[22px] font-medium text-ink-muted">{t.status}</span>
        <StatusChip state={state} />
      </div>
      <dl className="flex flex-col gap-3">
        <Detail
          icon={
            note?.submitted ? (
              <CircleCheckIcon className="size-5" />
            ) : (
              <MessageCircleIcon className="size-5" />
            )
          }
          label={t.noteToParent}
        >
          {!ended
            ? t.afterSession
            : !note
              ? t.notWritten
              : note.submitted
                ? t.submit.done
                : t.submit.draft}
        </Detail>
        <Detail
          icon={
            recording?.submitted ? (
              <CircleCheckIcon className="size-5" />
            ) : (
              <VideoIcon className="size-5" />
            )
          }
          label={t.recording}
        >
          {!ended
            ? t.afterSession
            : !recording
              ? t.notUploaded
              : recording.submitted
                ? t.submit.done
                : t.submit.draft}
        </Detail>
      </dl>
      {!ended && <p className="text-sm leading-6 font-medium text-ink-muted">{t.afterHelp}</p>}
      {children}
    </section>
  );
}

const NOTE_MAX = 1000;

const SEPARATOR = ", ";

/** "Thu 26 Nov, 6:52 PM" in the family time zone. */
function sentAt(locale: Locale, at: string, timeZone: string) {
  const { today, minute } = zonedNow(new Date(at), timeZone);
  return [shortDay(locale, today), formatTime(locale, minute)].join(SEPARATOR);
}

/**
 * Notes to the parent, after the session: none yet (with Send note), the note form, or the note
 * sent with the parent's reply. Voice messages are off while recordings are not kept (AUDIO_RETENTION_DAYS 0), so the
 * voice button shows but cannot be used.
 */
export function NotesCard({
  lesson,
  childName,
  note,
  timeZone,
  card,
  onChange,
  onWriting,
}: {
  lesson: { bookingId: string; date: string };
  childName: string;
  note: LessonNote | null;
  timeZone: string;
  card: string;
  onChange: (note: LessonNote | null) => void;
  /** The form is open: what is in it is not saved yet. */
  onWriting: (writing: boolean) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions;
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"save" | "delete" | null>(null);
  const name = isolate(childName);

  const write = (open: boolean) => {
    setText(note?.text ?? "");
    setFailed(null);
    setWriting(open);
    onWriting(open);
  };

  const save = async () => {
    const session = getSession();
    if (session.status !== "signed-in" || !text.trim()) return;
    setBusy(true);
    setFailed(null);
    const result = await saveLessonNote(session.token, lesson, text.trim());
    setBusy(false);
    if (!result.ok) return setFailed("save");
    setWriting(false);
    onWriting(false);
    onChange(result.data);
  };

  const remove = async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setBusy(true);
    setFailed(null);
    const result = await deleteLessonNote(session.token, lesson);
    setBusy(false);
    if (result.ok || result.error.kind === "not-found") onChange(null);
    else setFailed("delete");
  };

  return (
    <section aria-labelledby="session-notes" className={card}>
      <h2 id="session-notes" className="leading-6 font-bold text-ink">
        {fill(t.notesTitle, { name })}
      </h2>

      {note && !writing && (
        <div className="flex flex-col gap-1 rounded-card bg-secondary/60 p-4">
          <p className="flex gap-1 text-caption">
            <span className="font-bold text-ink">{t.you}</span>
            <span className="font-medium text-ink-muted">
              {note.submitted ? sentAt(locale, note.createdAt, timeZone) : t.submit.draft}
            </span>
          </p>
          <p dir="auto" className="leading-6 font-medium whitespace-pre-line text-ink">
            {note.text}
          </p>
        </div>
      )}

      {note && !note.submitted && !writing && (
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="secondary" disabled={busy} onClick={() => write(true)}>
            {t.editNote}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void remove()}>
            <TrashIcon className="size-5" />
            {t.deleteNote}
          </Button>
        </div>
      )}
      {failed === "delete" && <AlertBanner tone="danger">{t.noteDeleteFailed}</AlertBanner>}

      {/* The parent's one reply to the note. */}
      {note?.reply && (
        <div className="flex flex-col gap-1 rounded-card bg-surface-muted p-4">
          <p className="flex gap-1 text-caption">
            <span className="font-bold text-ink">{fill(t.parentOf, { name })}</span>
            <span className="font-medium text-ink-muted">
              {sentAt(locale, note.reply.createdAt, timeZone)}
            </span>
          </p>
          <p dir="auto" className="leading-6 font-medium whitespace-pre-line text-ink">
            {note.reply.text}
          </p>
        </div>
      )}

      {!note && !writing && (
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <span
            aria-hidden="true"
            className="grid size-22 place-items-center rounded-full bg-secondary text-on-secondary"
          >
            <MessageCircleIcon className="size-9" />
          </span>
          <h3 className="text-2xl leading-8 font-bold text-ink">{t.noNotesTitle}</h3>
          <p className="max-w-[420px] leading-7 font-medium text-ink-muted">
            {fill(t.noNotesBody, { name })}
          </p>
          <Button type="button" variant="primary" onClick={() => write(true)}>
            {t.writeNote}
          </Button>
        </div>
      )}

      {writing && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="session-note" className="leading-6 font-bold text-ink">
                {t.noteLabel}
              </label>
              <span
                id="session-note-count"
                className="text-caption font-medium text-ink-muted"
                dir="ltr"
              >
                {fill(t.noteCount, { count: String(text.length), max: String(NOTE_MAX) })}
              </span>
            </div>
            <textarea
              id="session-note"
              dir="auto"
              rows={4}
              maxLength={NOTE_MAX}
              value={text}
              aria-describedby="session-note-count"
              onChange={(event) => setText(event.target.value)}
              className={`resize-none rounded-control border-2 border-control bg-surface px-4 py-3 leading-6 font-medium text-ink placeholder:text-ink-muted hover:border-control-hover focus:border-primary ${FOCUS_RING}`}
            />
          </div>
          <div className="flex flex-col items-start gap-3 rounded-card bg-surface-muted p-4">
            <p className="text-sm leading-[22px] font-bold text-ink">{t.voiceTitle}</p>
            <button type="button" disabled className={buttonClasses("secondary")}>
              <MicIcon className="size-5" />
              {t.recordVoice}
            </button>
            <p className="text-caption font-medium text-ink-muted">{t.voiceLimit}</p>
          </div>
          {failed === "save" && <AlertBanner tone="danger">{t.noteFailed}</AlertBanner>}
          <Button type="submit" variant="primary" fullWidth disabled={busy || !text.trim()}>
            {t.saveNote}
          </Button>
          <Button type="button" variant="ghost" fullWidth onClick={() => write(false)}>
            {t.cancel}
          </Button>
        </form>
      )}
    </section>
  );
}
