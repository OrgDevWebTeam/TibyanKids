import { Button, Skeleton } from "@tibyan/ui";
import { type ComponentType, type ReactNode, useCallback, useEffect, useId, useState } from "react";
import { PageTitle } from "@/components/page-title";
import {
  BotIcon,
  ChevronForwardIcon,
  CircleCheckIcon,
  ClockIcon,
  GraduationCapIcon,
  HeadphonesIcon,
  MapIcon,
  MicIcon,
  RotateCcwIcon,
} from "@/features/dashboard/dashboard-icons";
import { type QuranProgress, getQuranProgress } from "@/features/quran/quran-progress";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { useSelectedChild } from "./dashboard-context";
import { CHIP } from "./domain-bars";

// Quran progress (SCR-P05): Figma "Parent Dashboard", section 5 "Quran Progress", and its "No
// memorized surahs yet" frames. From GET /children/:id/quran-progress (#173): where the child has
// reached and how much of that surah is memorized, how practice works, how many recordings wait for
// the teacher, and the surahs the child knows by heart.
//
// Not drawn, as the API has nothing for them yet (docs: quran-progress-notes.md): the teacher's
// name in "If needed: … reviews" (a word for the teacher instead), each waiting recording with its
// player and chip, and the teacher's card (their comment, voice note and Reply). A child who has not
// started has no place card.

/** The design's cards: card/radius, the surface, Elevation/1, border/subtle. */
const CARD =
  "flex flex-col gap-4 rounded-card border border-[#eeebf7] bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] dark:border-line";

/** Icon bubble: the brand at 12% behind a brand icon. */
const BUBBLE =
  "grid shrink-0 place-items-center rounded-full bg-[rgb(91_46_255/0.12)] text-primary";

/** The dashed boxes: the teacher's step, and the empty memorized surahs. */
const DASHED = "rounded-2xl border border-dashed border-line";

export function Component() {
  const child = useSelectedChild();
  return <QuranProgressTab key={child.id} childId={child.id} />;
}

function QuranProgressTab({ childId }: { childId: string }) {
  const { dict } = useI18n();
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
      ) : (
        <Progress progress={progress.data} />
      )}
    </>
  );
}

function Progress({ progress }: { progress: QuranProgress }) {
  const { dict, locale } = useI18n();
  const t = dict.quranProgress;
  const child = useSelectedChild();
  const gender = child.gender ?? "male";
  const named = (text: string) => text.replace("{name}", child.name);
  const { current, memorized } = progress;
  const percent = current ? `${current.percent}%` : "";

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
            {t.teacherReviews}
          </span>
          <ChevronForwardIcon className="hidden size-5 text-primary lg:block" />
          <span className="flex items-center gap-2 leading-6 font-bold text-success">
            <CircleCheckIcon className="size-5 shrink-0" />
            {t.progressUpdates}
          </span>
        </div>
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card
          icon={ClockIcon}
          title={t.pending}
          hint={t.pendingHint}
          badge={
            <span className={`${CHIP} bg-warning-tint text-warning`}>
              {progress.waitingForTeacher}
            </span>
          }
        />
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
