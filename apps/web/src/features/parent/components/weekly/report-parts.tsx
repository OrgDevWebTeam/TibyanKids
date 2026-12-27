import moonUrl from "@/assets/dashboard/moon.webp";
import { type ComponentType, type ReactNode, useEffect, useId } from "react";
import { formatTemplate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useDashboard } from "@/features/parent/utils/dashboard-context";
import { useChildStatus } from "@/features/parent/components/status-card";

// Weekly report (FE-12, BE-12): Figma "Parent Dashboard", section 4 "Weekly Reports", and section
// 10 "States · Weekly report not ready". The chosen child's report for one finished week
// (GET /children/:id/insights/weekly). A week with too little evidence says so in the Summary card and
// draws no conclusion.
//
// The API takes whole weeks only, so "From" picks a day of this week or the last 12
// (…/weekly/history) and "To" follows its week. The page opens on the last finished week's report, or on
// this week while there is none. The Summary card is the report's (#163); the other cards are the week's
// overview (week-overview.ts), so they have this week too (25/12): the XP on
// each planet, the active days, the family tasks done and not done in place of the design's
// Recommended actions, and the teachers' reviews in place of Needs reinforcement.

/** The design's cards: card/radius, the surface, Elevation/1. */
const SHELL =
  "flex flex-col rounded-card bg-surface shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

/** border/subtle at 1px. */
const EDGE = "border border-[#eeebf7] dark:border-line";
export const CARD = `${SHELL} ${EDGE} gap-4 p-6`;

/** Icon bubble: 40px, round, the brand at 12% behind a 20px brand icon. */
const BUBBLE =
  "grid size-10 shrink-0 place-items-center rounded-full bg-[rgb(91_46_255/0.12)] text-primary";

/**
 * "Report pending" (Figma `251:15727`): 640px wide and centred, space/8 inside, space/3 between; the
 * moon (`298:32175`, 140px), the heading and its line, and one dot per day of the last 7 with the
 * active ones filled ("4 of 7 days gathered"), from the child's status. The dots wait for the status and
 * stay out if it fails.
 */
export function ReportPending({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  const status = useChildStatus(childId);
  // This state has its own planets in the design; the page's come back when it goes.
  const { setPlanets } = useDashboard();
  useEffect(() => {
    setPlanets("weeklyPending");
    return () => setPlanets(undefined);
  }, [setPlanets]);
  return (
    <section
      className={`${SHELL} ${EDGE} mx-auto w-full max-w-[640px] items-center gap-3 p-8 text-center`}
    >
      <img src={moonUrl} alt="" width={140} height={140} className="size-35" />
      <div className="flex flex-col gap-1">
        <h3 className="text-2xl leading-8 font-bold text-ink">{t.pendingTitle}</h3>
        <p className="leading-6 font-medium text-ink-muted">{t.pendingBody}</p>
      </div>
      {status.status === "ready" && (
        <div className="flex flex-col items-center gap-2">
          <span aria-hidden="true" className="flex gap-2">
            {Array.from({ length: status.data.totalDays }, (_, day) => (
              <span
                key={day}
                className={`size-3 rounded-full ${day < status.data.activeDays ? "bg-success-fill" : "bg-line"}`}
              />
            ))}
          </span>
          <span className="text-caption font-medium text-ink-muted">
            {formatTemplate(locale, t.daysGathered, {
              active: status.data.activeDays,
              total: status.data.totalDays,
            })}
          </span>
        </div>
      )}
    </section>
  );
}

/** A card's line when the week has nothing for it. */
export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl bg-raised p-3 leading-6 font-medium text-ink-muted">{children}</p>
  );
}

/** A card of the report: its icon bubble, its title (H5) and hint (Caption), then its lines. */
export function ReportCard({
  icon: Icon,
  title,
  hint,
  className = "",
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  hint?: string;
  /** Its place in the phone's one-column order. */
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`${CARD} ${className}`}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={BUBBLE}>
          <Icon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col">
          <h3 id={id} className="text-lg leading-6 font-bold text-ink">
            {title}
          </h3>
          {hint && <p className="text-sm leading-5 font-medium text-ink-muted">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}
