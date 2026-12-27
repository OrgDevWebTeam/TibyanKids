import { Button, Skeleton } from "@tibyan/ui";
import { type ComponentType, type ReactNode, useCallback, useEffect, useId, useState } from "react";
import blueUrl from "@/assets/dashboard/planet-blue.webp";
import { PlanButton } from "@/shared/components/plan-limit";
import { PageTitle } from "@/shared/components/page-title";
import { fill } from "@/shared/utils/auth-rules";
import {
  BookOpenIcon,
  BotIcon,
  ChevronForwardIcon,
  CircleCheckIcon,
  ClockIcon,
  GraduationCapIcon,
  HeadphonesIcon,
  MapIcon,
  MicIcon,
  RotateCcwIcon,
} from "@/shared/components/dashboard-icons";
import { Avatar } from "@/shared/components/parent-frame";
import {
  type Overall,
  type Practice,
  type QuranProgress,
  type Review,
  type SurahName,
  type Waiting,
  getQuranProgress,
} from "@/features/parent/utils/quran-progress";
import { isolate } from "@/shared/utils/session-format";
import { formatAgo, formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { isFree } from "@/shared/utils/family-plan";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { ArabicReviewsCard } from "@/features/parent/components/arabic-reviews-card";
import { useDashboard, useSelectedChild } from "@/features/parent/utils/dashboard-context";
import { CHIP } from "@/features/parent/components/domain-bars";
import { RecordingClip, TeacherVoice } from "@/features/parent/components/review-clips";

// Quran progress (SCR-P05): Figma "Parent Dashboard", section 5 "Quran Progress", with its "No
// memorized surahs yet" and "Not started" frames. From GET /children/:id/quran-progress (#173, #184):
// how much of all the surahs is memorized and where the child is now, how practice works, the
// recordings waiting for the teacher, which the parent can play, the surahs the child knows by heart,
// and what the teacher said about each recording: text, a voice or both, only what was sent. The
// reviews card shows even before any review, so the parent knows what it is for (Osama, 15/12).

/** The design's cards: card/radius, the surface, Elevation/1, border/subtle. */
const CARD =
  "flex flex-col gap-4 rounded-card border border-[#eeebf7] bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] dark:border-line";

/** Icon bubble: the brand at 12% behind a brand icon. */
const BUBBLE =
  "grid shrink-0 place-items-center rounded-full bg-[rgb(91_46_255/0.12)] text-primary";

/** The dashed boxes: the teacher's step, and the empty memorized surahs. */
const DASHED = "rounded-2xl border border-dashed border-line";

/** The rows of Pending review and Teacher reviews, and where the child is: the raised tint. */
const TINT = "rounded-2xl bg-raised";

export function Component() {
  const child = useSelectedChild();
  return <QuranProgressTab key={child.id} childId={child.id} />;
}

/** Whether the plan sends no recording to a teacher. What was sent before still shows. */
const useNoReview = () => useDashboard().plan?.limits.teacherReview === false;

function QuranProgressTab({ childId }: { childId: string }) {
  const { dict } = useI18n();
  const noReview = useNoReview();
  const t = dict.quranProgress;
  const [progress, setProgress] = useState<ApiResult<QuranProgress>>();

  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setProgress(undefined);
    setProgress(await getQuranProgress(session.token, childId));
  }, [childId]);

  useEffect(() => void load(), [load]);

  return (
    <>
      <PageTitle title={t.title} />
      <div className="flex flex-col gap-1">
        <h2 className="text-[32px] leading-10 font-bold text-ink">{t.title}</h2>
        <p className="leading-6 font-medium text-ink-muted">
          {noReview ? dict.planLimit.quranSubtitle : t.subtitle}
        </p>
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
      ) : progress.data.current || progress.data.memorized.length > 0 ? (
        <Progress progress={progress.data} />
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

function Progress({ progress }: { progress: QuranProgress }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const child = useSelectedChild();
  const noReview = useNoReview();
  const { plan } = useDashboard();
  const gender = child.gender ?? "male";
  const named = (text: string) => text.replace("{name}", child.name);
  const { current, memorized, reviews, overall, reviewer } = progress;
  // Only what there is to hear; the API does the same for what waits
  const practice = progress.practice.filter((item) => item.hasRecording);

  return (
    <>
      <OverallCard overall={overall} current={current} hint={named(t.overallHint[gender])} />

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
            {noReview ? (
              dict.planLimit.noReviewShort
            ) : reviewer?.name ? (
              <bdi>{fill(t.teacherReviewsNamed, { name: reviewer.name })}</bdi>
            ) : (
              t.teacherReviews
            )}
          </span>
          {noReview ? (
            <PlanButton free={isFree(plan)} className="lg:ms-auto" />
          ) : (
            <>
              <ChevronForwardIcon className="hidden size-5 text-primary lg:block" />
              <span className="flex items-center gap-2 leading-6 font-bold text-success">
                <CircleCheckIcon className="size-5 shrink-0" />
                {t.progressUpdates}
              </span>
            </>
          )}
        </div>
      </Card>

      {/* Desktop: what waits and the surahs in the first column, the reviews in the second.
          Phones: one after the other, in that order. */}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          {(!noReview || progress.waiting.length + practice.length > 0) && (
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
              {progress.waiting.length + practice.length > 0 ? (
                <ul className="flex flex-col gap-3">
                  {progress.waiting.map((item) => (
                    <WaitingRow key={item.attemptId} item={item} teacher={reviewer?.name} />
                  ))}
                  {practice.map((item) => (
                    <PracticeRow key={item.attemptId} item={item} name={current?.name} />
                  ))}
                </ul>
              ) : (
                <p
                  className={`${DASHED} px-6 py-6 text-center text-sm leading-5 font-medium text-ink-muted`}
                >
                  {t.nothingPending}
                </p>
              )}
            </Card>
          )}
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
        {(!noReview || reviews.length > 0) && <TeacherReviews reviews={reviews} />}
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

/** "Recorded today", "Recorded yesterday", or the day it was recorded. */
function useRecordedOn() {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  return (recordedAt: string) => {
    const date = new Date(recordedAt);
    const days = calendarDaysAgo(date, new Date());
    if (days <= 0) return t.recordedToday;
    if (days === 1) return t.recordedYesterday;
    return fill(t.recordedOn, {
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

/** "Surah Al-Ikhlas, Ayah 4", or "Ayah 4" when the surah has no name. */
function usePlace() {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  return (name: SurahName | null | undefined, ayah: number) => {
    const values = { ayah: formatNumber(locale, ayah) };
    return name ? fill(t.place, { ...values, surah: name[locale] }) : fill(t.ayahOnly, values);
  };
}

/** Overall progress: how much of all the surahs is memorized, and where the child is now. */
function OverallCard({
  overall,
  current,
  hint,
}: {
  overall: Overall;
  current: QuranProgress["current"];
  hint: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const place = usePlace();
  const percent = (value: number) => `${formatNumber(locale, value)}%`;
  return (
    <Card
      icon={BookOpenIcon}
      title={t.overall}
      hint={hint}
      badge={
        <span className="shrink-0 text-[32px] leading-10 font-bold text-primary" dir="ltr">
          {percent(overall.percent)}
        </span>
      }
    >
      <div
        role="meter"
        aria-label={t.overall}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={overall.percent}
        aria-valuetext={percent(overall.percent)}
        className="h-3 overflow-hidden rounded-full bg-line"
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${overall.percent}%` }} />
      </div>
      {current && (
        <dl className={`${TINT} flex flex-col gap-0.5 px-4 py-3`}>
          <dt className="text-sm leading-5 font-medium text-ink-muted">{t.learningNow}</dt>
          <dd className="flex flex-wrap items-baseline justify-between gap-x-3 text-lg leading-7 font-bold text-ink">
            <bdi>{place(current.name, current.ayah)}</bdi>
            <span className="text-sm leading-5 font-medium text-ink-muted">
              {fill(t.ofSurah, { percent: percent(current.percent) })}
            </span>
          </dd>
        </dl>
      )}
    </Card>
  );
}

/** A waiting recitation: the ayah and when, why it went to the teacher, and its recording. */
function WaitingRow({ item, teacher }: { item: Waiting; teacher?: string | null }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const why =
    item.reason === "not_checked"
      ? t.notChecked
      : item.about
        ? fill(t.unsureAbout, { about: item.about[locale] })
        : t.unsure;
  return (
    <AttemptRow
      item={item}
      hint={why}
      chip={
        <span className={`${CHIP} bg-warning-tint text-warning`}>
          {teacher ? fill(t.withNamed, { teacher: isolate(teacher) }) : t.withTeacher}
        </span>
      }
    />
  );
}

/** An attempt to practise more: the ayah and when, the tries left, and its recording. */
function PracticeRow({ item, name }: { item: Practice; name: SurahName | undefined }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  return (
    <AttemptRow
      item={{ ...item, name: name ?? null }}
      hint={plural(locale, item.triesLeft, t.polish)}
      chip={<span className={`${CHIP} bg-secondary text-on-secondary`}>{t.practiseMore}</span>}
    />
  );
}

function AttemptRow({
  item,
  hint,
  chip,
}: {
  item: Pick<Waiting, "attemptId" | "name" | "ayah" | "recordedAt">;
  hint: string;
  chip: ReactNode;
}) {
  const child = useSelectedChild();
  const place = usePlace();
  const recordedOn = useRecordedOn();
  return (
    <li className={`${TINT} flex flex-col gap-3 p-4`}>
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="leading-6 font-bold text-ink">{place(item.name, item.ayah)}</p>
          <p className="text-sm leading-5 font-medium text-ink-muted">
            {recordedOn(item.recordedAt)}
          </p>
          <p className="text-sm leading-5 font-medium text-ink-muted">{hint}</p>
        </div>
        <span className="shrink-0">{chip}</span>
      </div>
      <RecordingClip childId={child.id} attemptId={item.attemptId} ayah={item.ayah} />
    </li>
  );
}

/** How many reviews show before "Show all". */
const REVIEWS_SHOWN = 3;

/**
 * What the teacher said about each recording, the newest first. Before any review it still shows, with what will appear here.
 */
function TeacherReviews({ reviews }: { reviews: Review[] }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const [all, setAll] = useState(false);
  const shown = all ? reviews : reviews.slice(0, REVIEWS_SHOWN);

  return (
    <Card icon={GraduationCapIcon} title={t.reviews} hint={t.reviewsHint}>
      {reviews.length === 0 ? (
        <div className={`${DASHED} flex flex-col gap-1 px-6 py-6 text-center`}>
          <p className="leading-6 font-bold text-ink">{t.noReview}</p>
          <p className="text-sm leading-5 font-medium text-ink-muted">{t.noReviewBody}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((review) => (
            <ReviewRow key={`${review.attemptId}-${review.reviewedAt}`} review={review} />
          ))}
        </ul>
      )}
      {reviews.length > REVIEWS_SHOWN && (
        <Button
          variant="ghost"
          aria-expanded={all}
          onClick={() => setAll((value) => !value)}
          className="self-start"
        >
          {all ? t.showLess : fill(t.showAll, { count: formatNumber(locale, reviews.length) })}
        </Button>
      )}
    </Card>
  );
}

/** One review: the recording it is about, the decision, and only what the teacher sent. */
function ReviewRow({ review }: { review: Review }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const child = useSelectedChild();
  const place = usePlace();
  const name = review.teacher?.name ?? t.teacher;
  return (
    <li className={`${TINT} flex flex-col gap-4 p-4`}>
      <div className="flex items-start gap-3">
        <Avatar name={name} size="row" letters={2} />
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="leading-6 font-bold text-ink">{place(review.name, review.ayah)}</p>
          <p className="text-sm leading-5 font-bold text-ink">
            {fill(t.reviewedBy, { teacher: isolate(name) })}
          </p>
          <p className="text-sm leading-5 font-medium text-ink-muted">
            {formatAgo(locale, new Date(review.reviewedAt), new Date())}
          </p>
        </div>
        <span
          className={`${CHIP} shrink-0 ${review.decision === "correct" ? "bg-success-tint text-success" : "bg-warning-tint text-warning"}`}
        >
          {t.arabic.decisions[review.decision]}
        </span>
      </div>
      {review.hasRecording && (
        <Part label={fill(t.childRecording, { name: isolate(child.name) })}>
          <RecordingClip childId={child.id} attemptId={review.attemptId} ayah={review.ayah} />
        </Part>
      )}
      {review.comment && (
        <Part label={t.note}>
          <p className="border-s-4 border-primary ps-3 leading-6 font-medium whitespace-pre-line text-ink rtl:leading-7">
            <bdi>{review.comment}</bdi>
          </p>
        </Part>
      )}
      {review.voice && (
        <Part label={t.voiceNote}>
          <TeacherVoice childId={child.id} attemptId={review.attemptId} voice={review.voice} />
        </Part>
      )}
    </li>
  );
}

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm leading-5 font-bold text-ink-muted">{label}</p>
      {children}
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
