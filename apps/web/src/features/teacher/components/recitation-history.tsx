import { StatusBadge, type StatusTone } from "@tibyan/ui";
import { useId, useState } from "react";
import { ChevronDownIcon, LockIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill, happenedAt, isolate } from "@/shared/utils/session-format";
import type { FocusArea } from "@/features/teacher/utils/review-format";
import type { AttemptDecision, EarlierAttempt } from "@/features/teacher/api/notes-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { localZone, CardTitle, Fact } from "./recitation-parts";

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
