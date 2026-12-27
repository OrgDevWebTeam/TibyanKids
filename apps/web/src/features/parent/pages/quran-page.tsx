import { Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useState } from "react";
import { PlanButton } from "@/shared/components/plan-limit";
import { PageTitle } from "@/shared/components/page-title";
import { fill } from "@/shared/utils/auth-rules";
import {
  ChevronForwardIcon,
  CircleCheckIcon,
  ClockIcon,
  GraduationCapIcon,
  MapIcon,
  RotateCcwIcon,
} from "@/shared/components/dashboard-icons";
import { type QuranProgress, getQuranProgress } from "@/features/parent/utils/quran-progress";
import { formatNumber, plural } from "@/shared/i18n/format";
import { isFree } from "@/shared/utils/family-plan";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { ArabicReviewsCard } from "@/features/parent/components/arabic-reviews-card";
import { useDashboard, useSelectedChild } from "@/features/parent/utils/dashboard-context";
import { CHIP } from "@/features/parent/components/domain-bars";
import { CARD, BUBBLE, DASHED, Card } from "@/features/parent/components/quran/quran-look";
import { NotStarted, STEPS, OverallCard } from "@/features/parent/components/quran/quran-overview";
import { WaitingRow, PracticeRow } from "@/features/parent/components/quran/quran-rows";
import { TeacherReviews } from "@/features/parent/components/quran/teacher-reviews";

// Quran progress (SCR-P05): Figma "Parent Dashboard", section 5 "Quran Progress", with its "No
// memorized surahs yet" and "Not started" frames. From GET /children/:id/quran-progress (#173, #184):
// how much of all the surahs is memorized and where the child is now, how practice works, the
// recordings waiting for the teacher, which the parent can play, the surahs the child knows by heart,
// and what the teacher said about each recording: text, a voice or both, only what was sent. The
// reviews card shows even before any review, so the parent knows what it is for (Osama, 15/12).

/** The Quran progress of the chosen child. */
export function Component() {
  const child = useSelectedChild();
  return <QuranProgressTab key={child.id} childId={child.id} />;
}

/** Whether the plan sends no recording to a teacher. What was sent before still shows. */
const useNoReview = () => useDashboard().plan?.limits.teacherReview === false;

/** Reads the child's Quran progress. */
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

/** The surahs, the recitations and what waits for a teacher. */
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
