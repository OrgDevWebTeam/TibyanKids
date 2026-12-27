import { AlertBanner, Button, Dialog, StatusBadge, type StatusTone, TextField } from "@tibyan/ui";
import { type ReactNode, useId, useState } from "react";
import {
  ChevronDownIcon,
  CircleCheckIcon,
  ClockIcon,
  LockIcon,
  ShieldCheckIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill, happenedAt, isolate } from "@/shared/utils/session-format";
import {
  type FocusArea,
  ayahWord,
  confidenceOf,
  inJuzAmma,
  levelNumber,
} from "@/features/teacher/utils/review-format";
import {
  type AttemptDecision,
  type EarlierAttempt,
  type NoteDetail,
  noteVoice,
  type QuranReportReason,
  reportQuranAyah,
} from "@/features/teacher/api/teacher-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { AudioClip } from "@/shared/components/audio-clip";
import { RecordingPlayer } from "./recording-player";

// The cards of the recitation review (Figma "Teacher dashboard", 11 · Recitation review). The
// flags' times in the child's recording are left out (the AI gives none).

/** The longest note to the parent the API takes (TEACHER_COMMENT_MAX). */
export const NOTE_MAX = 500;

/** The teacher's own time zone, where "Draft saved · 4:15 PM" and the dates are read. */
export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

type Strings = ReturnType<typeof useI18n>["dict"]["teacher"]["recitation"];

/** "Juz’ Amma, Level 2" (or "· Level 2" in the learning context), or "Level 2". */
export function levelLine(t: Strings, surah: number, note: NoteDetail, short = false) {
  if (!note.level) return undefined;
  const level = String(levelNumber(note.level));
  if (!inJuzAmma(surah)) return fill(t.levelOnly, { level });
  return fill(short ? t.juzAmmaLevelShort : t.juzAmmaLevel, { level });
}

function CardTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="text-lg leading-7 font-bold text-ink">
      {children}
    </h2>
  );
}

/** Listen: the ayah as the API serves it, and the child's recording when the note has one. */
export function ListenCard({
  ayahLine,
  text,
  recording,
}: {
  ayahLine: string;
  text: string | undefined;
  recording?: { noteId: string; childName: string; onAskAgain?: () => void };
}) {
  const { dict } = useI18n();
  const t = dict.teacher.recitation;
  const id = useId();
  return (
    <section aria-labelledby={id} className={TEACHER_CARD}>
      <CardTitle id={id}>{t.listen}</CardTitle>
      <div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 lg:p-6">
        <p className="text-sm leading-5 font-bold text-ink-muted">{ayahLine}</p>
        {text && (
          // The text the API serves, never typed here. Amiri Quran is the design's font; it is not
          // in the app, so the browser's Arabic font shows until it is added.
          <p
            lang="ar"
            dir="rtl"
            className="font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif] text-[32px] leading-[1.7] text-ink"
          >
            {text}
          </p>
        )}
      </div>
      {recording ? (
        <RecordingPlayer {...recording} />
      ) : (
        <p className="rounded-card bg-surface-muted p-4 text-sm leading-[22px] font-medium text-ink-muted">
          {t.recordingClosed}
        </p>
      )}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm leading-5 font-medium text-ink-muted">{label}</dt>
      <dd className="text-sm leading-5 font-bold text-ink">{value}</dd>
    </div>
  );
}

/** AI output and flags: the model's result, how sure it was, and each word it flagged. */
export function AiCard({ note, text }: { note: NoteDetail; text: string | undefined }) {
  const { dict } = useI18n();
  const t = dict.teacher.recitation;
  const id = useId();
  const checked = note.aiChecked !== false;
  // Nothing is flagged in an Arabic reading: the AI only says whether it heard the word
  const flags = note.reading === undefined;
  const sure = confidenceOf(note.findings);
  const result = note.aiDecision && t.results[note.aiDecision as keyof typeof t.results];

  return (
    <section aria-labelledby={id} className={TEACHER_CARD}>
      <CardTitle id={id}>
        {checked && flags
          ? fill(t.aiOutput, { count: String(note.findings.length) })
          : t.aiOutputPlain}
      </CardTitle>
      {checked ? (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            {result && <Fact label={t.result} value={result} />}
            {sure && (
              <Fact
                label={t.confidence}
                value={fill(t.confidenceLevels[sure.level], { percent: `${sure.percent}%` })}
              />
            )}
            <Fact label={t.checked} value={flags ? t.checkedValue : t.checkedReading} />
          </dl>
          {note.findings.length > 0 ? (
            <ol className="flex flex-col gap-3">
              {note.findings.map((finding, index) => {
                const word = ayahWord(text, finding.wordIndex) ?? String(finding.wordIndex);
                const title = t.flagTitles[finding.code as keyof typeof t.flagTitles];
                const body = t.flagBodies[finding.code as keyof typeof t.flagBodies];
                return (
                  <li
                    key={`${finding.wordIndex}-${finding.code}`}
                    className="flex items-start gap-3 rounded-card border border-line p-4"
                  >
                    {/* The list is numbered already: the circle only shows it. */}
                    <span
                      aria-hidden="true"
                      className="grid size-7 shrink-0 place-items-center rounded-full bg-warning-fill text-sm leading-5 font-bold text-ink"
                    >
                      {index + 1}
                    </span>
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="leading-6 font-bold text-ink">{title ?? finding.code}</p>
                      {body && (
                        <p className="text-sm leading-[22px] font-medium text-ink-muted">
                          {fill(body, { word: isolate(word) })}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            flags && (
              <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.noFlags}</p>
            )
          )}
        </>
      ) : (
        <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.notChecked}</p>
      )}
    </section>
  );
}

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

const PRIOR_TONE: Record<AttemptDecision, StatusTone> = {
  accepted: "success",
  error: "warning",
  poor_audio: "neutral",
  uncertain: "neutral",
};

/** Prior attempts: the child's earlier tries of this ayah, newest first, folding away. */
export function PriorAttemptsCard({
  attempts,
  childName,
  ofReading = false,
}: {
  attempts: EarlierAttempt[];
  childName: string;
  /** Of an Arabic word or sentence, which has no flags. */
  ofReading?: boolean;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.recitation;
  const id = useId();
  const [open, setOpen] = useState(true);
  const zone = localZone();
  const now = new Date();

  return (
    <section aria-labelledby={id} className={TEACHER_CARD}>
      <div className="flex items-center justify-between gap-3">
        <CardTitle id={id}>{fill(t.prior, { count: String(attempts.length) })}</CardTitle>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-label={t.priorToggle}
          onClick={() => setOpen((value) => !value)}
          className={`grid size-10 shrink-0 place-items-center rounded-control text-link hover:bg-surface-muted ${FOCUS_RING}`}
        >
          <ChevronDownIcon className={`size-5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      <div id={`${id}-list`} hidden={!open}>
        {attempts.length === 0 ? (
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {fill(ofReading ? t.firstReading : t.firstAttempt, { child: isolate(childName) })}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {attempts.map((attempt, index) => {
              const day = happenedAt(locale, attempt.at, zone, now).day;
              return (
                <li
                  key={attempt.at}
                  className="flex items-center justify-between gap-3 rounded-card border border-line px-4 py-3"
                >
                  <div className="flex min-w-0 flex-col">
                    <p className="text-sm leading-5 font-bold text-ink">
                      {fill(t.attempt, { number: String(attempts.length - index), day })}
                    </p>
                    {!ofReading && (
                      <p className="text-sm leading-5 font-medium text-ink-muted">
                        {attempt.flags === 1
                          ? t.aiFlagOne
                          : fill(t.aiFlags, { count: String(attempt.flags) })}
                      </p>
                    )}
                  </div>
                  {attempt.decision && (
                    <StatusBadge tone={PRIOR_TONE[attempt.decision]}>
                      {t.priorStatus[attempt.decision]}
                    </StatusBadge>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Learning context: only what this Quran review needs; other subjects stay private. */
export function LearningContextCard({
  level,
  focus,
  surahLine,
  lastReview,
  intro,
}: {
  level: string | undefined;
  focus: FocusArea[];
  surahLine?: string;
  /** "Needs practice · 30 Nov" (My students' details). */
  lastReview?: string;
  /** The line under the title, when it is not the recitation review's. */
  intro?: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.recitation;
  const id = useId();
  const names = focus.map((area) => t.focusNames[area]).join(locale === "ar" ? "، " : ", ");
  const focusLine = locale === "en" ? names.charAt(0).toUpperCase() + names.slice(1) : names;

  const notShared = (
    <span className="flex items-center gap-2 font-medium text-ink-muted">
      <LockIcon className="size-4 shrink-0" />
      {t.notShared}
    </span>
  );

  return (
    <section aria-labelledby={id} className={TEACHER_CARD}>
      <CardTitle id={id}>{t.context}</CardTitle>
      <p className="text-sm leading-5 font-medium text-ink-muted">{intro ?? t.contextIntro}</p>
      <dl className="flex flex-col gap-4">
        {level && <Fact label={t.level} value={level} />}
        {focus.length > 0 && <Fact label={t.focus} value={focusLine} />}
        {surahLine && <Fact label={t.currentSurah} value={surahLine} />}
        {lastReview && <Fact label={t.lastReview} value={lastReview} />}
        <Fact label={t.otherSubjects} value={notShared} />
        <Fact label={t.otherNotes} value={notShared} />
      </dl>
    </section>
  );
}

const FLAG_REASONS = ["verse_text", "reference_audio", "inappropriate", "other"] as const;

/**
 * Flagging content: the teacher reports that the Quran content of this ayah is wrong (POST
 * /teacher/quran-reports). The report names the ayah only; children and parents never see it.
 * The button shows while the recording waits for a review, as in the design.
 */
export function FlagContentCard({
  surah,
  surahLabel,
  ayah,
  canFlag,
  onSent,
}: {
  surah: number;
  surahLabel: string;
  ayah: number;
  canFlag: boolean;
  onSent: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.recitation.flag;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<QuranReportReason>("verse_text");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"details" | "already-reported" | "failed">();

  function close() {
    if (busy) return;
    setOpen(false);
    setProblem(undefined);
  }

  async function send() {
    if (reason === "other" && !details.trim()) {
      setProblem("details");
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in" || busy) return;
    setBusy(true);
    setProblem(undefined);
    const result = await reportQuranAyah(session.token, { surah, ayah, reason, details });
    setBusy(false);
    if (result === "sent") {
      setOpen(false);
      setReason("verse_text");
      setDetails("");
      onSent();
      return;
    }
    setProblem(result);
  }

  return (
    <section aria-labelledby={id} className={TEACHER_CARD}>
      <CardTitle id={id}>{t.title}</CardTitle>
      <p className="text-sm leading-[22px] font-medium text-ink">{t.body}</p>
      {canFlag && (
        <Button variant="secondary" fullWidth onClick={() => setOpen(true)}>
          {t.button}
        </Button>
      )}
      <Dialog
        open={open}
        onClose={close}
        title={t.dialogTitle}
        closeLabel={dict.teacher.recitation.close}
        actions={
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>
              {t.cancel}
            </Button>
            <Button type="submit" form={`${id}-form`} loading={busy}>
              {t.send}
            </Button>
          </>
        }
      >
        <form
          id={`${id}-form`}
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <p className="leading-6 font-medium text-ink-muted">{t.dialogBody}</p>
          <dl className="flex flex-col gap-0.5">
            <dt className="text-sm leading-5 font-medium text-ink-muted">{t.content}</dt>
            <dd className="text-sm leading-5 font-bold text-ink">
              {fill(t.contentValue, { surah: surahLabel, ayah: String(ayah) })}
            </dd>
          </dl>
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-2 leading-6 font-bold text-ink">{t.whatsWrong}</legend>
            {FLAG_REASONS.map((value) => (
              <label
                key={value}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control leading-6 font-bold text-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
              >
                <input
                  type="radio"
                  name={`${id}-reason`}
                  value={value}
                  checked={reason === value}
                  onChange={() => {
                    setReason(value);
                    setProblem(undefined);
                  }}
                  className="size-5 accent-[var(--tibyan-primary)]"
                />
                {t.reasons[value]}
              </label>
            ))}
          </fieldset>
          <TextField
            id={`${id}-details`}
            label={t.details}
            note={reason === "other" ? undefined : t.optional}
            placeholder={t.detailsPlaceholder}
            value={details}
            maxLength={NOTE_MAX}
            required={reason === "other"}
            error={problem === "details" ? t.detailsNeeded : undefined}
            onChange={(event) => {
              setDetails(event.target.value);
              setProblem(undefined);
            }}
          />
          {(problem === "already-reported" || problem === "failed") && (
            <AlertBanner tone={problem === "failed" ? "danger" : "info"}>
              {problem === "failed" ? t.failed : t.already}
            </AlertBanner>
          )}
        </form>
      </Dialog>
    </section>
  );
}
