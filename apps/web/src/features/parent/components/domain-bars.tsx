import { changeText, type StatusBar } from "@/features/parent/utils/child-status";
import { DOMAIN, domainColours } from "@/features/parent/utils/growth-cards";
import { useI18n } from "@/shared/i18n/locale-data";

// The domain bars of "Status at a glance" (dashboard) and of the weekly report's Progress card
// (Figma "Parent Dashboard", sections 1 and 4): per domain its name, its change from the week
// before ("+8%", "−8%" or "Steady") and a bar in the domain's colour. A domain without evidence has
// an empty bar and no chip.

/** Tag text: Badge, 14/14 ExtraBold. */
export const CHIP =
  "inline-flex items-center gap-1 rounded-full px-3 py-1 text-caption leading-none font-extrabold";

/** One bar for each planet. */
export function DomainBars({ bars, className = "" }: { bars: StatusBar[]; className?: string }) {
  return (
    <ul className={`flex flex-col gap-4 ${className}`}>
      {bars.map((bar) => (
        <DomainBar key={bar.domain} bar={bar} />
      ))}
    </ul>
  );
}

/** How far the child is on a planet, and the change. */
function DomainBar({ bar }: { bar: StatusBar }) {
  const { dict, locale } = useI18n();
  const name = dict.growth.domains[bar.domain];
  const change = changeText(locale, bar);
  return (
    <li style={domainColours(bar.domain)} className={`flex flex-col gap-2 ${DOMAIN}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="leading-6 font-bold text-ink">{name}</span>
        {bar.trend === "steady" && (
          <span className={`${CHIP} bg-success-tint text-success`}>
            {dict.dashboard.status.steady}
          </span>
        )}
        {change && (
          <span className={`${CHIP} bg-[var(--growth-tint)] text-[var(--growth-text)]`}>
            <TrendGlyph down={bar.trend === "declined"} />
            <span dir="ltr">{change}</span>
          </span>
        )}
      </div>
      <div
        role="meter"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={bar.percentage ?? 0}
        aria-valuetext={
          bar.percentage === null ? dict.growth.chips.notAssessed : `${bar.percentage}%`
        }
        className="h-2 overflow-hidden rounded-full bg-line"
      >
        {bar.percentage !== null && (
          <div
            className="h-full rounded-full bg-[var(--growth-fill)]"
            style={{ width: `${bar.percentage}%` }}
          />
        )}
      </div>
    </li>
  );
}

/** Lucide trending-up / trending-down, mirrored in Arabic so it points along the reading. */
function TrendGlyph({ down }: { down: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="size-4 shrink-0 rtl:-scale-x-100"
    >
      {down ? (
        <>
          <path d="M16 17h6v-6" />
          <path d="m22 17-8.5-8.5-5 5L2 7" />
        </>
      ) : (
        <>
          <path d="M16 7h6v6" />
          <path d="m22 7-8.5 8.5-5-5L2 17" />
        </>
      )}
    </svg>
  );
}
