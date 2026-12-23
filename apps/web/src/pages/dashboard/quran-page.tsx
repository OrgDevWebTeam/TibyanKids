import { Button, Skeleton } from "@tibyan/ui";
import { type ComponentType, type ReactNode, useCallback, useEffect, useId, useState } from "react";
import blueUrl from "@/assets/dashboard/planet-blue.webp";
import { PageTitle } from "@/components/page-title";
import { fill } from "@/features/auth/auth-rules";
import {
  BotIcon,
  ChevronForwardIcon,
  CircleCheckIcon,
  ClockIcon,
  GraduationCapIcon,
  HeadphonesIcon,
  MapIcon,
  MicIcon,
  PlayIcon,
  RotateCcwIcon,
} from "@/features/dashboard/dashboard-icons";
import { Avatar } from "@/features/dashboard/parent-frame";
import { type TeacherMessage } from "@/features/messages/messages-api";
import {
  type Practice,
  type QuranProgress,
  type Review,
  type Waiting,
  getQuranProgress,
} from "@/features/quran/quran-progress";
import { listTeachers, type Teacher } from "@/features/sessions/sessions-api";
import { formatAgo, formatDate, formatNumber, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { ArabicReviewsCard } from "./arabic-reviews-card";
import { useSelectedChild } from "./dashboard-context";
import { CHIP } from "./domain-bars";
import { BARS, ReplyComposer, SentReply } from "./home-cards";

// Quran progress (SCR-P05): Figma "Parent Dashboard", section 5 "Quran Progress", with its "No
// memorized surahs yet" and "Not started" frames. From GET /children/:id/quran-progress (#173, #184):
// where the child has reached and how much of that surah is memorized, how practice works, the
// recitations waiting for the teacher, the surahs the child knows by heart, and the teacher's latest
// review with their comment. "Reply" writes to that teacher as on the dashboard home (the design has
// no frame of its own for it). The teacher's card shows even before any review, so the parent knows
// what it is for (Osama, 15/12).
//
// Drawn as the design has them, waiting on the API (docs: design-api-audit, section 6): the play
// buttons and the teacher's voice note (off until there is something to play), what the AI was
// unsure about, and the attempts to practise more.

/** The design's cards: card/radius, the surface, Elevation/1, border/subtle. */
const CARD =
  "flex flex-col gap-4 rounded-card border border-[#eeebf7] bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] dark:border-line";

/** Icon bubble: the brand at 12% behind a brand icon. */
const BUBBLE =
  "grid shrink-0 place-items-center rounded-full bg-[rgb(91_46_255/0.12)] text-primary";

/** The dashed boxes: the teacher's step, and the empty memorized surahs. */
const DASHED = "rounded-2xl border border-dashed border-line";

/** The rows of Pending review and the teacher's comment: the raised tint. */
const TINT = "rounded-2xl bg-raised";

export function Component() {
  const child = useSelectedChild();
  return <QuranProgressTab key={child.id} childId={child.id} />;
}

function QuranProgressTab({ childId }: { childId: string }) {
  const { dict } = useI18n();
  const t = dict.quranProgress;
  const [progress, setProgress] = useState<ApiResult<QuranProgress>>();
  const [teachers, setTeachers] = useState<Teacher[]>([]);

  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setProgress(undefined);
    // The child's teachers name the card before any review; the tab does not wait on them.
    void listTeachers(session.token, childId).then((result) => {
      if (result.ok) setTeachers(result.data.teachers);
    });
    setProgress(await getQuranProgress(session.token, childId));
  }, [childId]);

  useEffect(() => void load(), [load]);

  return (
    <>
      <PageTitle title={t.title} />
      <div className="flex flex-col gap-1">
        <h2 className="text-[32px] leading-10 font-bold text-ink">{t.title}</h2>
        <p className="leading-6 font-medium text-ink-muted">{t.subtitle}</p>
      </div>

      {!progress ? (
        <div aria-busy="true" className="flex flex-col gap-6">
          <div className={CARD}>
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-2 w-full" />
          </div>
          <div className={CARD}>
            <Skeleton className="h-10 w-1/2" />
            <Skeleton className="h-20 w-full" />
          </div>
        </div>
      ) : !progress.ok ? (
        <div role="alert" className={`${CARD} items-start`}>
          <p className="font-bold text-ink">{t.loadFailed}</p>
          <Button variant="secondary" onClick={() => void load()}>
            {dict.common.retry}
          </Button>
        </div>
      ) : progress.data.current ? (
        <Progress progress={progress.data} teachers={teachers} />
      ) : (
        <NotStarted />
      )}
      <ArabicReviewsCard childId={childId} card={CARD} />
    </>
  );
}

/** "Not started" frames: one card, the flat violet planet (planet-blue), the line and its hint. */
function NotStarted() {
  const { dict } = useI18n();
  const t = dict.quranProgress;
  return (
    <section className={`${CARD} items-center gap-3 px-8 py-12 text-center`}>
      <img src={blueUrl} alt="" width={96} height={96} className="size-24" />
      <h3 className="text-2xl leading-8 font-bold text-ink">{t.notStarted}</h3>
      <p className="text-sm leading-5 font-medium text-ink-muted">{t.notStartedHint}</p>
    </section>
  );
}

function Progress({ progress, teachers }: { progress: QuranProgress; teachers: Teacher[] }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const child = useSelectedChild();
  const gender = child.gender ?? "male";
  const named = (text: string) => text.replace("{name}", child.name);
  const { current, memorized, review } = progress;
  const percent = current ? `${current.percent}%` : "";
  // Who reviews: the teacher of the latest review, or else the child's first teacher.
  const assigned = teachers[0];
  const teacher: ReviewTeacher | undefined = review?.teacher
    ? { id: review.teacher.id, name: review.teacher.name ?? undefined }
    : assigned && { id: assigned.id, name: assigned.name };

  return (
    <>
      {current && (
        <section className={CARD}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <h3 className="text-lg leading-6 font-bold text-ink">
                {t.place
                  .replace("{surah}", current.name[locale])
                  .replace("{ayah}", String(current.ayah))}
              </h3>
              <p className="text-sm leading-5 font-medium text-ink-muted">
                {named(t.placeHint[gender])}
              </p>
            </div>
            <span className={`${CHIP} shrink-0 bg-success-tint text-success`} dir="ltr">
              {percent}
            </span>
          </div>
          <div
            role="meter"
            aria-label={current.name[locale]}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={current.percent}
            aria-valuetext={percent}
            className="h-2 overflow-hidden rounded-full bg-line"
          >
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${current.percent}%` }}
            />
          </div>
        </section>
      )}

      <Card icon={RotateCcwIcon} title={t.practice} hint={t.practiceHint}>
        <ol className="flex flex-col gap-4 lg:flex-row lg:items-start">
          {STEPS.map(({ key, icon: Icon }, index) => (
            <li
              key={key}
              className="relative flex items-center gap-3 lg:flex-1 lg:flex-col lg:gap-2 lg:text-center"
            >
              <span aria-hidden="true" className={`${BUBBLE} size-12`}>
                <Icon className="size-6" />
              </span>
              <span className="flex flex-col">
                <span className="leading-6 font-bold text-ink">{t.steps[key].title}</span>
                <span className="text-sm leading-5 font-medium text-ink-muted">
                  {t.steps[key].hint}
                </span>
              </span>
              {index < STEPS.length - 1 && (
                <ChevronForwardIcon className="absolute -end-2.5 top-3 hidden size-5 text-primary lg:block" />
              )}
            </li>
          ))}
        </ol>
        <div
          className={`${DASHED} flex flex-col gap-2 px-4 py-3 lg:flex-row lg:items-center lg:gap-4`}
        >
          <span className="flex items-center gap-2 leading-6 font-bold text-ink">
            <GraduationCapIcon className="size-5 shrink-0 text-primary" />
            {teacher?.name ? (
              <bdi>{fill(t.teacherReviewsNamed, { name: teacher.name })}</bdi>
            ) : (
              t.teacherReviews
            )}
          </span>
          <ChevronForwardIcon className="hidden size-5 text-primary lg:block" />
          <span className="flex items-center gap-2 leading-6 font-bold text-success">
            <CircleCheckIcon className="size-5 shrink-0" />
            {t.progressUpdates}
          </span>
        </div>
      </Card>

      {/* Desktop: Pending review and the teacher in the first column, the surahs in the second.
          Phones: one after the other, in that order. */}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <Card
            icon={ClockIcon}
            title={t.pending}
            hint={t.pendingHint}
            badge={
              <span className={`${CHIP} bg-warning-tint text-warning`}>
                {formatNumber(locale, progress.waitingForTeacher)}
              </span>
            }
          >
            {(progress.waiting.length > 0 || progress.practice.length > 0) && (
              <ul className="flex flex-col gap-3">
                {progress.waiting.map((item) => (
                  <WaitingRow key={item.attemptId} item={item} />
                ))}
                {progress.practice.map((item) => (
                  <PracticeRow key={item.attemptId} item={item} />
                ))}
              </ul>
            )}
          </Card>
          <TeacherCard review={review} teacher={teacher} />
        </div>
        <Card
          icon={MapIcon}
          title={t.memorized}
          hint={
            memorized.length > 0
              ? named(plural(locale, memorized.length, t.memorizedCount[gender]))
              : t.noneYet
          }
        >
          {memorized.length > 0 ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {memorized.map(({ surah, name }) => (
                <li
                  key={surah}
                  className="flex items-center gap-2 rounded-2xl bg-success-tint px-4 py-3"
                >
                  <CircleCheckIcon className="size-5 shrink-0 text-success" />
                  <span className="min-w-0 leading-6 font-bold text-ink">{name[locale]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className={`${DASHED} flex flex-col items-center gap-2 px-6 py-8 text-center`}>
              <span aria-hidden="true" className={`${BUBBLE} size-10`}>
                <MapIcon className="size-5" />
              </span>
              <p className="text-lg leading-6 font-bold text-ink">{t.emptyTitle}</p>
              <p className="text-sm leading-5 font-medium text-ink-muted">
                {named(t.emptyBody[gender])}
              </p>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

const STEPS = [
  { key: "listen", icon: HeadphonesIcon },
  { key: "record", icon: MicIcon },
  { key: "check", icon: BotIcon },
  { key: "repeat", icon: RotateCcwIcon },
] as const;

type ReviewTeacher = { id: string; name?: string };

/** "Ayah 4 · today", "Ayah 4 · recorded yesterday", or the day it was recorded. */
function useAyahLine() {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  return (ayah: number, recordedAt: string) => {
    const date = new Date(recordedAt);
    const values = { ayah: formatNumber(locale, ayah) };
    const days = calendarDaysAgo(date, new Date());
    if (days <= 0) return fill(t.ayahToday, values);
    if (days === 1) return fill(t.ayahYesterday, values);
    return fill(t.ayahOn, {
      ...values,
      date: formatDate(locale, date, { day: "numeric", month: "short" }),
    });
  };
}

/** Whole calendar days between two dates, in the parent's time zone. */
function calendarDaysAgo(date: Date, now: Date): number {
  const day = (value: Date) =>
    Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / (24 * 60 * 60 * 1000);
  return day(now) - day(date);
}

/** A waiting recitation: play, the ayah and when, why it went to the teacher, "With teacher". */
function WaitingRow({ item }: { item: Waiting }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const line = useAyahLine();
  const why =
    item.reason === "not_checked"
      ? t.notChecked
      : item.about
        ? fill(t.unsureAbout, { about: item.about[locale] })
        : t.unsure;
  return (
    <AttemptRow
      ayah={item.ayah}
      hasRecording={item.hasRecording}
      title={line(item.ayah, item.recordedAt)}
      hint={why}
      chip={<span className={`${CHIP} bg-warning-tint text-warning`}>{t.withTeacher}</span>}
    />
  );
}

/** An attempt to practise more: play, the ayah and when, the tries left, "Practise more". */
function PracticeRow({ item }: { item: Practice }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const line = useAyahLine();
  return (
    <AttemptRow
      ayah={item.ayah}
      hasRecording={item.hasRecording}
      title={line(item.ayah, item.recordedAt)}
      hint={plural(locale, item.triesLeft, t.polish)}
      chip={<span className={`${CHIP} bg-secondary text-on-secondary`}>{t.practiseMore}</span>}
    />
  );
}

function AttemptRow({
  ayah,
  hasRecording,
  title,
  hint,
  chip,
}: {
  ayah: number;
  hasRecording: boolean;
  title: string;
  hint: string;
  chip: ReactNode;
}) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  return (
    <li className={`${TINT} flex items-center gap-4 p-4`}>
      {/* No recording is kept yet (contract decision 7), so play stays off until there is one. */}
      <button
        type="button"
        disabled={!hasRecording}
        aria-label={fill(t.play, { ayah: formatNumber(locale, ayah) })}
        title={hasRecording ? undefined : t.noRecording}
        className="grid size-12 shrink-0 place-items-center rounded-full bg-surface text-primary shadow-[0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_15%,transparent)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed"
      >
        <PlayIcon className="size-5" />
      </button>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="leading-6 font-bold text-ink">{title}</span>
        <span className="text-sm leading-5 font-medium text-ink-muted">{hint}</span>
      </span>
      <span className="shrink-0">{chip}</span>
    </li>
  );
}

/**
 * The teacher's latest review: who, which ayah and when, their comment and voice note, and Reply.
 * Before any review it still shows, with who will review and what will appear here.
 */
function TeacherCard({ review, teacher }: { review: Review | null; teacher?: ReviewTeacher }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const child = useSelectedChild();
  const id = useId();
  const [reply, setReply] = useState<TeacherMessage | null>(null);
  const name = teacher?.name ?? t.teacher;
  const sub = review
    ? fill(t.reviewed, {
        ayah: formatNumber(locale, review.ayah),
        ago: formatAgo(locale, new Date(review.reviewedAt), new Date()),
      })
    : t.noReview;
  const comment = review?.comment ?? null;
  const quote = comment && (locale === "ar" ? `«${comment}»` : `“${comment}”`);

  return (
    <section aria-labelledby={id} className={CARD}>
      <div className="flex items-center gap-3">
        <Avatar name={name} size="row" letters={2} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 id={id} className="text-lg leading-6 font-bold text-ink">
            <bdi>{name}</bdi>
          </h3>
          <p className="text-sm leading-5 font-medium text-ink-muted">{sub}</p>
        </div>
      </div>
      <div className={`${TINT} flex flex-col gap-3 p-4`}>
        <p className="leading-6 font-medium text-ink rtl:leading-7">
          {quote ? <bdi>{quote}</bdi> : t.noReviewBody}
        </p>
        <VoiceNote />
      </div>
      {teacher &&
        (reply ? (
          <SentReply reply={reply} />
        ) : (
          <ReplyComposer
            key={`${child.id}-${teacher.id}`}
            childId={child.id}
            teacherId={teacher.id}
            name={name}
            onSent={setReply}
          />
        ))}
    </section>
  );
}

/**
 * The teacher's voice note, as drawn: play, the bars and the length. The API has no voice comment
 * yet (asked of Mohammad and Maya), so play is off and says so.
 */
function VoiceNote() {
  const { dict } = useI18n();
  const t = dict.quranProgress;
  return (
    <div className="flex items-center gap-3 rounded-full bg-surface p-1.5 pe-4">
      <button
        type="button"
        disabled
        aria-label={t.noVoice}
        title={t.noVoice}
        className="grid size-10 shrink-0 cursor-not-allowed place-items-center rounded-full bg-primary text-on-primary opacity-60"
      >
        <PlayIcon className="size-4 fill-current" />
      </button>
      <span aria-hidden="true" className="flex h-7 flex-1 items-center justify-between gap-0.5">
        {BARS.map((height, index) => (
          <span
            key={index}
            className="w-0.5 rounded-full bg-primary/50"
            style={{ height: `${height}px` }}
          />
        ))}
      </span>
    </div>
  );
}

/** A card of the tab: its icon bubble, its title (H5) and hint (Caption), a badge at the end. */
function Card({
  icon: Icon,
  title,
  hint,
  badge,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  hint: string;
  badge?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={CARD}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`${BUBBLE} size-10`}>
          <Icon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 id={id} className="text-lg leading-6 font-bold text-ink">
            {title}
          </h3>
          <p className="text-sm leading-5 font-medium text-ink-muted">{hint}</p>
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}
