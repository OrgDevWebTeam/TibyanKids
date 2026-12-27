import { Skeleton } from "@tibyan/ui";
import { useI18n } from "@/shared/i18n/locale-data";
import { LoaderCircleIcon } from "@/shared/components/dashboard-icons";

// Figma "tibyan v2", States · Dashboard loading (Desktop 1440 and Mobile 390, EN and AR, light and
// dark): under the child's header, the greeting's two lines, the status card, the cards (two side
// by side on desktop, one on phones), and the line saying what is loading. Every block is bg/raised:
// radius/sm (8px) for lines, radius/md (12px) for rows, a pill where the design has 999px. Widths
// are the design's: the phone's under lg, the desktop's from lg, never wider than the page.

/** Skeleton · status and Skeleton · card: card/radius, border/subtle, Elevation/1. Phones: 16px
 * padding and 12px between; desktop: 24px and 16px. */
const CARD =
  "flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] lg:gap-4 lg:p-6";

/** Hidden from assistive tech; the line under it says what is loading, once. */
export function DashboardLoading() {
  const { dict } = useI18n();

  return (
    <>
      {/* Stack: 12px between. 260×36 and 300×18 on phones, 360×36 and 480×18 on desktop. */}
      <div aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-9 w-full max-w-65 rounded-lg! lg:max-w-90" />
        <Skeleton className="h-4.5 w-full max-w-75 rounded-lg! lg:max-w-120" />
      </div>

      {/* Skeleton · status: a 160×28 pill, two 24px lines (310 and 270 on phones, 600 and 420 on
          desktop) and two 10px bars (310 on phones, the card's width on desktop). */}
      <div aria-hidden="true" className={CARD}>
        <Skeleton className="h-7 w-40 rounded-full!" />
        <Skeleton className="h-6 w-full max-w-77.5 rounded-lg! lg:max-w-150" />
        <Skeleton className="h-6 w-full max-w-67.5 rounded-lg! lg:max-w-105" />
        <Skeleton className="h-2.5 w-full max-w-77.5 rounded-full! lg:max-w-none" />
        <Skeleton className="h-2.5 w-full max-w-77.5 rounded-full! lg:max-w-none" />
      </div>

      {/* Row: two cards with 24px between on desktop; Stack: one card on phones. */}
      <div aria-hidden="true" className="grid gap-6 lg:grid-cols-2">
        {[0, 1].map((card) => (
          <div key={card} className={`${CARD} ${card === 1 ? "hidden lg:flex" : ""}`}>
            {/* A 40px circle and a 180×20 line, 12px between. */}
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 shrink-0 rounded-full!" />
              <Skeleton className="h-5 w-45 rounded-lg!" />
            </div>
            {/* 56, 120 and 56px rows: 310px wide on phones, the card's width on desktop. */}
            <Skeleton className="h-14 w-full max-w-77.5 lg:max-w-none" />
            <Skeleton className="h-30 w-full max-w-77.5 lg:max-w-none" />
            <Skeleton className="h-14 w-full max-w-77.5 lg:max-w-none" />
          </div>
        ))}
      </div>

      {/* Row: icon/loader-circle (20px, brand) and Body Small (14/22, 14/24 in Arabic) in
          text/secondary, 8px between. */}
      <p
        role="status"
        className="flex items-center gap-2 text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6"
      >
        <LoaderCircleIcon className="size-5 shrink-0 text-primary motion-safe:animate-spin" />
        {dict.dashboard.gathering}
      </p>
    </>
  );
}
