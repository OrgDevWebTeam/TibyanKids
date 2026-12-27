import { Skeleton } from "@tibyan/ui";
import { useI18n } from "@/shared/i18n/locale-data";
import { LoaderCircleIcon } from "@/shared/components/dashboard-icons";

// The dashboard while it loads: grey blocks with the sizes of what comes.

/** A grey card: 16px padding and 12px between on phones, 24px and 16px on desktops. */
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

      {/* The status card's grey blocks: a pill, two lines and two bars. */}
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

      {/* A row with the turning loader and its words, 8px between. */}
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
