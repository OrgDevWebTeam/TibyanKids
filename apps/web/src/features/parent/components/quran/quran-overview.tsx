import blueUrl from "@/assets/dashboard/planet-blue.webp";
import { fill } from "@/shared/utils/auth-rules";
import {
  BookOpenIcon,
  BotIcon,
  HeadphonesIcon,
  MicIcon,
  RotateCcwIcon,
} from "@/shared/components/dashboard-icons";
import type { Overall, QuranProgress } from "@/features/parent/utils/quran-progress";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { CARD, TINT, Card } from "./quran-look";
import { usePlace } from "./quran-rows";

/** "Not started" frames: one card, the flat violet planet (planet-blue), the line and its hint. */
export function NotStarted() {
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

export const STEPS = [
  { key: "listen", icon: HeadphonesIcon },
  { key: "record", icon: MicIcon },
  { key: "check", icon: BotIcon },
  { key: "repeat", icon: RotateCcwIcon },
] as const;

/** Overall progress: how much of all the surahs is memorized, and where the child is now. */
export function OverallCard({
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
