import { NavLink } from "react-router";
import {
  CircleHelpIcon,
  CalendarIcon,
  CreditCardIcon,
  ChartColumnIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
  MailIcon,
  SettingsIcon,
  TriangleAlertIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { useI18n } from "@/shared/i18n/locale-data";

// The approved nine, and Emails.
const PAGES = [
  { key: "dashboard", Icon: LayoutDashboardIcon },
  { key: "users", Icon: UsersIcon },
  { key: "sessions", Icon: CalendarIcon },
  { key: "supportFlags", Icon: CircleHelpIcon },
  { key: "audit", Icon: ListChecksIcon },
  { key: "subscriptions", Icon: CreditCardIcon },
  { key: "revenue", Icon: ChartColumnIcon },
  { key: "reported", Icon: TriangleAlertIcon },
  { key: "emails", Icon: MailIcon },
  { key: "settings", Icon: SettingsIcon },
] as const;

type PageKey = (typeof PAGES)[number]["key"];

/** The admin's pages that exist; the others wait for their APIs. */
const PAGE_PATHS: Partial<Record<PageKey, string>> = {
  dashboard: "admin",
  users: "admin/users",
  supportFlags: "admin/support-flags",
  sessions: "admin/sessions",
  audit: "admin/audit",
  reported: "admin/reports",
  emails: "admin/emails",
  settings: "admin/settings",
  subscriptions: "admin/subscriptions",
  revenue: "admin/revenue",
};

const ROW = `relative flex min-h-14 w-full items-center gap-3 rounded-control px-3 py-2 text-start ${FOCUS_RING}`;

/**
 * Admin shell sidebar: "Platform console" and "Operations and security" over a divider, then the
 * pages (56px rows, radius/md, 12px between the icon and Body). The current page is a secondary
 * pill with a 3px primary bar at its start.
 */
export function AdminSidebar({
  collapsed = false,
  newReports,
  openFlags,
  denied,
}: {
  /** For staff of another role: only the page they are on, which says so, is a link. */
  denied?: "settings" | "subscriptions" | "revenue";
  collapsed?: boolean;
  newReports?: number;
  openFlags?: number;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin;

  const label = collapsed ? "md:max-lg:sr-only" : undefined;
  return (
    <div className="flex flex-col gap-4">
      <div
        className={
          "flex flex-col border-b border-line px-1 pb-4 " + (collapsed ? "md:max-lg:hidden" : "")
        }
      >
        <span className="leading-6 font-bold text-ink">{t.console}</span>
        <span className="text-sm leading-[22px] font-medium text-ink-muted">{t.consoleSub}</span>
      </div>
      <nav aria-label={t.pagesLabel}>
        <ul className="flex flex-col gap-1">
          {PAGES.map(({ key, Icon }) => {
            const path = denied && key !== denied ? undefined : PAGE_PATHS[key];
            const badge =
              key === "supportFlags" ? openFlags : key === "reported" ? newReports : undefined;
            return (
              <li key={key}>
                {path ? (
                  <NavLink
                    end={key === "dashboard"}
                    title={t.pages[key]}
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
                        <span className={label}>{t.pages[key]}</span>
                        {!!badge && (
                          <span
                            className={
                              "ms-auto rounded-full bg-danger px-1.5 text-xs font-bold text-white " +
                              (collapsed
                                ? "md:max-lg:absolute md:max-lg:end-0 md:max-lg:top-1"
                                : "")
                            }
                          >
                            {badge.toLocaleString(locale)}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                ) : (
                  <button
                    type="button"
                    disabled
                    title={t.pages[key] + " · " + t.unavailable}
                    className={`${ROW} cursor-not-allowed leading-6 font-medium text-ink-muted`}
                  >
                    <Icon className="size-6 shrink-0 text-ink-muted" />
                    <span className={label}>{t.pages[key]}</span>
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
