import { NavLink } from "react-router";
import {
  AwardIcon,
  BookOpenIcon,
  CircleHelpIcon,
  GraduationCapIcon,
  KeyIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
  SettingsIcon,
  TriangleAlertIcon,
  UsersIcon,
} from "./dashboard-icons";
import { FOCUS_RING } from "./parent-frame";
import { useI18n } from "@/i18n/locale-data";

// The frame of the platform admin's pages (Figma "Platform Admin", section 1 · Admin shell, FE-14):
// the same pattern as the teacher's sidebar. The audit log and the teacher assignments lead to their
// pages; the pages without an API (users, roles, support flags, reward rules, reported content,
// settings) are drawn as designed and wait for theirs. The design's badges on Support flags and Reported content count
// items that have no API either, so they are not drawn.

const PAGES = [
  { key: "dashboard", Icon: LayoutDashboardIcon },
  { key: "users", Icon: UsersIcon },
  { key: "roles", Icon: KeyIcon },
  { key: "reviews", Icon: ListChecksIcon },
  { key: "assignments", Icon: GraduationCapIcon },
  { key: "quranPlan", Icon: BookOpenIcon },
  { key: "supportFlags", Icon: CircleHelpIcon },
  { key: "audit", Icon: ListChecksIcon },
  { key: "rewardRules", Icon: AwardIcon },
  { key: "reported", Icon: TriangleAlertIcon },
  { key: "settings", Icon: SettingsIcon },
] as const;

type PageKey = (typeof PAGES)[number]["key"];

/** The admin's pages that exist; the others wait for their APIs. */
const PAGE_PATHS: Partial<Record<PageKey, string>> = {
  reviews: "admin/reviews",
  assignments: "admin/assignments",
  quranPlan: "admin/quran-plan",
  audit: "admin/audit",
};

const ROW = `relative flex min-h-14 w-full items-center gap-3 rounded-control px-3 py-2 text-start ${FOCUS_RING}`;

/**
 * Admin shell sidebar: "Platform console" and "Operations and security" over a divider, then the
 * pages (56px rows, radius/md, 12px between the icon and Body). The current page is a secondary
 * pill with a 3px primary bar at its start.
 */
export function AdminSidebar() {
  const { dict, locale } = useI18n();
  const t = dict.admin;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col border-b border-line px-1 pb-4">
        <span className="leading-6 font-bold text-ink">{t.console}</span>
        <span className="text-sm leading-[22px] font-medium text-ink-muted">{t.consoleSub}</span>
      </div>
      <nav aria-label={t.pagesLabel}>
        <ul className="flex flex-col gap-1">
          {PAGES.map(({ key, Icon }) => {
            const path = PAGE_PATHS[key];
            return (
              <li key={key}>
                {path ? (
                  <NavLink
                    to={`/${locale}/${path}`}
                    className={({ isActive }) =>
                      [
                        ROW,
                        isActive
                          ? "bg-secondary leading-5 font-bold text-on-secondary before:absolute before:start-0 before:h-6 before:w-[3px] before:rounded-full before:bg-primary"
                          : "leading-6 font-medium text-ink hover:bg-surface-muted",
                      ].join(" ")
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={`size-6 shrink-0 ${isActive ? "text-primary" : "text-ink-muted"}`}
                        />
                        {key === "reviews" ? dict.reviewAdmin.assign : t.pages[key]}
                      </>
                    )}
                  </NavLink>
                ) : (
                  <button
                    type="button"
                    aria-disabled="true"
                    className={`${ROW} leading-6 font-medium text-ink`}
                  >
                    <Icon className="size-6 shrink-0 text-ink-muted" />
                    {key === "reviews" ? dict.reviewAdmin.assign : t.pages[key]}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
