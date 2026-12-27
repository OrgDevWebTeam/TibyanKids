import { type ReactNode, useId } from "react";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill, isolate } from "@/shared/utils/session-format";
import {
  ayahWord,
  confidenceOf,
  inJuzAmma,
  levelNumber,
} from "@/features/teacher/utils/review-format";
import type { NoteDetail } from "@/features/teacher/api/notes-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { RecordingPlayer } from "./recording-player";

// The cards of the recitation review (Figma "Teacher dashboard", 11 · Recitation review). The
// flags' times in the child's recording are left out (the AI gives none).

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

/** The title of a card. */
export function CardTitle({ id, children }: { id: string; children: ReactNode }) {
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

/** One fact with its label. */
export function Fact({ label, value }: { label: string; value: ReactNode }) {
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
