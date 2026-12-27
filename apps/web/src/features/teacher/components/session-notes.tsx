import { useState } from "react";
import { AlertBanner, Button, buttonClasses } from "@tibyan/ui";
import { MessageCircleIcon, MicIcon, TrashIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { fill, formatTime, isolate, shortDay } from "@/shared/utils/session-format";
import { zonedNow } from "@/shared/utils/weekly-time";
import type { Locale } from "@/shared/i18n/config";
import { deleteLessonNote, saveLessonNote } from "@/features/teacher/api/lesson-api";
import type { LessonNote } from "@/features/teacher/api/past-lessons-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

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
