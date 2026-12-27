import { type ReactNode, useId } from "react";
import { CircleCheckIcon, ClockIcon, ShieldCheckIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill, happenedAt, isolate } from "@/shared/utils/session-format";
import { type NoteDetail, noteVoice } from "@/features/teacher/api/notes-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { AudioClip } from "@/shared/components/audio-clip";
import { localZone, CardTitle } from "./recitation-parts";

// The cards of the recitation review (Figma "Teacher dashboard", 11 · Recitation review). The
// flags' times in the child's recording are left out (the AI gives none).

/** The longest note to the parent the API takes (TEACHER_COMMENT_MAX). */
export const NOTE_MAX = 500;

/** Your note for the parent: saved as a draft on this device while the teacher writes. */
export function NoteCard({
  childName,
  text,
  onChange,
  savedAt,
  children,
}: {
  childName: string;
  text: string;
  onChange: (text: string) => void;
  /** The voice recorder, under the text. */
  children?: ReactNode;
  /** When the draft was last saved (ISO), or undefined before the first save. */
  savedAt: string | undefined;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.recitation;
  const id = useId();
  const child = isolate(childName);
  const saved = savedAt && happenedAt(locale, savedAt, localZone(), new Date());

  return (
    <section aria-labelledby={id} className={TEACHER_CARD}>
      <CardTitle id={id}>
        <label htmlFor={`${id}-note`}>{fill(t.noteTitle, { child })}</label>
      </CardTitle>
      <textarea
        id={`${id}-note`}
        value={text}
        maxLength={NOTE_MAX}
        rows={3}
        onChange={(event) => onChange(event.target.value)}
        className={`min-h-[120px] w-full resize-y rounded-control border border-primary bg-surface px-4 py-3 leading-7 font-medium text-ink ${FOCUS_RING}`}
      />
      <div className="flex flex-col gap-2 text-sm leading-5 font-medium text-ink-muted">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2">
            {saved ? (
              <CircleCheckIcon className="size-4 shrink-0 text-success" />
            ) : (
              <ClockIcon className="size-4 shrink-0" />
            )}
            {saved ? fill(t.draftSaved, { time: saved.time }) : t.draftAuto}
          </p>
          <p>{fill(t.count, { count: String(text.length), max: String(NOTE_MAX) })}</p>
        </div>
      </div>
      {children}
      <div className="text-sm leading-5 font-medium text-ink-muted">
        <p className="flex items-center gap-2">
          <ShieldCheckIcon className="size-4 shrink-0" />
          {fill(t.onlyFamily, { child })}
        </p>
      </div>
    </section>
  );
}

/** Your note (sent): what the teacher wrote or said with the decision, only what was sent. */
export function SentNoteCard({
  note: { id: noteId, comment, voice, decidedAt },
}: {
  note: Pick<NoteDetail, "id" | "comment" | "voice" | "decidedAt">;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.recitation;
  const id = useId();
  const at = decidedAt && happenedAt(locale, decidedAt, localZone(), new Date());
  return (
    <section aria-labelledby={id} className={TEACHER_CARD}>
      <CardTitle id={id}>{t.sentNoteTitle}</CardTitle>
      <div className="flex flex-col gap-2 rounded-card bg-secondary p-4">
        <p className="flex items-baseline gap-1.5 text-sm leading-5">
          <span className="font-bold text-ink">{t.you}</span>
          {at && (
            <span className="font-medium text-ink-muted">
              {fill(at.today ? t.sentToday : t.sentOn, { day: at.day, time: at.time })}
            </span>
          )}
        </p>
        {comment && <p className="leading-7 font-medium whitespace-pre-line text-ink">{comment}</p>}
        {voice &&
          (voice.available ? (
            <AudioClip
              load={async () => {
                const session = getSession();
                return session.status === "signed-in"
                  ? noteVoice(session.token, noteId)
                  : { ok: false, error: { kind: "unauthorized" } };
              }}
              playLabel={t.voice.play}
              pauseLabel={t.voice.pause}
            />
          ) : (
            <p className="text-sm leading-5 font-medium text-ink-muted">{t.voice.gone}</p>
          ))}
      </div>
    </section>
  );
}
