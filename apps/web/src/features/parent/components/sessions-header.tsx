import { buttonClasses } from "@tibyan/ui";
import { type ReactNode } from "react";
import { Link } from "react-router";
import { PlayIcon } from "@/shared/components/dashboard-icons";
import { canBook } from "@/shared/utils/family-plan";
import { useI18n } from "@/shared/i18n/locale-data";
import { useDashboard } from "@/features/parent/utils/dashboard-context";

// Card: radius/2xl, border/subtle, 24px padding (16px on phones), 16px gap, Elevation/1.
export const SESSIONS_CARD =
  "flex flex-col gap-4 rounded-card border border-line bg-surface p-4 lg:p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** The label of the way to the teachers: with no session left in the plan, only a look at them. */
export function useBookLabel() {
  const { dict } = useI18n();
  const { kids, plan } = useDashboard();
  const childIds = kids.map((kid) => kid.id);
  return canBook(plan, childIds) ? dict.sessions.bookOneToOne : dict.planLimit.seeTeachers;
}

/**
 * The head of the Sessions pages (Figma "Parent Dashboard", section 14): the heading (H2 title, Body
 * subtitle, 4px apart) with the main action (on Upcoming, also the way to the past recordings), then the page's alerts, then the tabs, which are links.
 */
export function SessionsHeader({
  tab,
  children,
}: {
  tab: "upcoming" | "past";
  children?: ReactNode;
}) {
  const { dict, locale } = useI18n();
  const t = dict.sessions;
  const label = useBookLabel();
  const home = `/${locale}/dashboard/sessions`;
  const tabs = [
    { id: "upcoming", to: home },
    { id: "past", to: `${home}/past` },
  ] as const;
  return (
    <>
      <header className="flex flex-col gap-6 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-[2rem] leading-10 font-bold text-ink">{t.title}</h1>
          <p className="leading-6 font-medium text-ink-muted">{t.subtitle}</p>
        </div>
        <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
          {tab === "upcoming" && (
            <Link
              to={`${home}/past`}
              className={`${buttonClasses("secondary", "md", true)} lg:w-auto`}
            >
              <PlayIcon className="size-5" />
              {t.viewRecordings}
            </Link>
          )}
          <Link to={`${home}/book`} className={`${buttonClasses("primary", "md", true)} lg:w-auto`}>
            {label}
          </Link>
        </div>
      </header>

      {children}

      <nav aria-label={t.tabsLabel} className="border-b border-line">
        <ul className="-mb-px flex gap-2 overflow-x-auto">
          {tabs.map(({ id, to }) => (
            <li key={id}>
              <Link
                to={to}
                aria-current={id === tab ? "page" : undefined}
                className={`flex min-h-11 items-center px-4 py-3 ${FOCUS_RING} ${
                  id === tab
                    ? "border-b-3 border-primary leading-5 font-bold text-link"
                    : "rounded-t-sm border-b border-line leading-6 font-medium text-ink-muted hover:text-ink"
                }`}
              >
                {t.tabs[id]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
