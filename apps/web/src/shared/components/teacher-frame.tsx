import { type ReactNode, useEffect } from "react";
import { Link, NavLink } from "react-router";
import {
  BellIcon,
  CalendarIcon,
  CircleCheckIcon,
  ClockIcon,
  CloseIcon,
  LayoutDashboardIcon,
  MicIcon,
  SettingsIcon,
  TriangleAlertIcon,
  UserIcon,
  UsersIcon,
} from "./dashboard-icons";
import { Avatar, FOCUS_RING } from "./parent-frame";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

// The frame of the teacher's pages (Figma "Teacher Dashboard", section 0, TD/Sidebar): the same
// pattern as the parent's sidebar. Notifications is drawn as designed and waits for its page; the
// others lead to theirs.

/** Card: radius/2xl, border/subtle, 24px padding (16px on phones), Elevation/1. */
export const TEACHER_CARD =
  "flex flex-col gap-4 rounded-card border border-line bg-surface p-4 lg:p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

// In the design's order (13 · Dashboard). Report is not in it: it sits before Settings
const PAGES = [
  { key: "dashboard", Icon: LayoutDashboardIcon },
  { key: "availability", Icon: ClockIcon },
  { key: "sessions", Icon: CalendarIcon },
  { key: "reviews", Icon: MicIcon },
  { key: "students", Icon: UsersIcon },
  { key: "notifications", Icon: BellIcon },
  { key: "profile", Icon: UserIcon },
  { key: "report", Icon: TriangleAlertIcon },
  { key: "settings", Icon: SettingsIcon },
] as const;

type PageKey = (typeof PAGES)[number]["key"];

/** The teacher's pages that exist; Notifications waits for its page. */
const PAGE_PATHS: Partial<Record<PageKey, string>> = {
  dashboard: "teacher/dashboard",
  notifications: "teacher/notifications",
  profile: "teacher/profile",
  availability: "teacher/availability",
  sessions: "teacher/sessions",
  reviews: "teacher/reviews",
  students: "teacher/students",
  report: "teacher/report",
  settings: "teacher/settings",
};

const ROW = `relative flex min-h-14 w-full items-center gap-3 rounded-control px-3 py-2 text-start ${FOCUS_RING}`;

/**
 * TD/Sidebar: the teacher's avatar, name and role, then the pages (56px rows, radius/md, 12px
 * between the icon and Body). The current page is a secondary pill with a 3px primary bar at its
 * start. Reserved sessions shows how many parent replies are new, Quran reviews how many recordings
 * wait (Badge: feedback/error/fill, text/onFill).
 */
export function TeacherSidebar({
  name,
  waiting,
  replies,
}: {
  name?: string;
  waiting: number;
  replies: number;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher;

  return (
    <div className="flex flex-col gap-6">
      {/* The teacher, then a border/subtle line above the pages. */}
      <div className="flex items-center gap-3 border-b border-line px-1 pb-6">
        <Avatar name={name || t.role} size="sidebar" letters={2} />
        <div className="flex min-w-0 flex-col">
          {name && (
            <span className="truncate leading-6 font-bold text-ink">
              <bdi>{name}</bdi>
            </span>
          )}
          <span className="text-sm leading-[22px] font-medium text-ink-muted">{t.role}</span>
        </div>
      </div>
      <nav aria-label={t.pagesLabel}>
        <ul className="flex flex-col gap-1">
          {PAGES.map(({ key, Icon }) => {
            const path = PAGE_PATHS[key];
            const count = key === "reviews" ? waiting : key === "sessions" ? replies : 0;
            const badge = count > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className="ms-auto grid h-6 min-w-6 place-items-center rounded-full bg-danger-fill px-1.5 text-sm leading-[14px] font-extrabold text-on-fill"
                >
                  {count}
                </span>
                <span className="sr-only">
                  {plural(locale, count, key === "reviews" ? t.waiting : t.newReplies)}
                </span>
              </>
            );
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
                        {t.pages[key]}
                        {badge}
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
                    {t.pages[key]}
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

/** A page's header: the H2 title and its Body subtitle, 4px apart, and what sits at its end. */
export function TeacherPageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  /** Left out where the design has none, as under Quran reviews' "Review sent". */
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h1 className="text-[2rem] leading-10 font-bold text-ink">{title}</h1>
        {subtitle !== undefined && (
          <p className="leading-6 font-medium text-ink-muted">{subtitle}</p>
        )}
      </div>
      {children}
    </header>
  );
}

/**
 * A tab of the design's underlined tabs: the current one, another page (`to`), one that changes
 * the list in place (`onSelect`), or one that waits for its API (neither).
 */
export function TabLink({
  current,
  children,
  to,
  onSelect,
  tall = false,
}: {
  current: boolean;
  children: ReactNode;
  to?: string;
  /** Missing while the tab's list has no API. */
  onSelect?: () => void;
  /** About 60px high, as Quran reviews' tabs are; else 44px. */
  tall?: boolean;
}) {
  const pad = tall ? "py-4.5" : "py-3";
  if (current) {
    return (
      <span
        aria-current="page"
        className={`flex min-h-11 items-center border-b-3 border-primary px-4 ${pad} leading-5 font-bold text-link`}
      >
        {children}
      </span>
    );
  }
  const className = `flex min-h-11 items-center rounded-t-sm border-b border-line px-4 ${pad} leading-6 font-medium text-ink-muted hover:text-ink ${FOCUS_RING}`;
  if (to) {
    return (
      <Link to={to} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-disabled={onSelect ? undefined : "true"}
      onClick={onSelect}
      className={className}
    >
      {children}
    </button>
  );
}

/**
 * Toast · Success: a short note at the top of the page after an action (circle-check in the
 * bright success fill, a written title, never colour alone). It leaves by itself after a few
 * seconds or with its close button; screen readers hear it once (role="status").
 */
export function SuccessToast({
  title,
  body,
  closeLabel,
  onClose,
  inline = false,
}: {
  title: string;
  body: string;
  closeLabel: string;
  onClose: () => void;
  /**
   * In the page, full width above its title, as in Quran reviews' "Review sent"; else it floats
   * under the top bar.
   */
  inline?: boolean;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 6000);
    return () => window.clearTimeout(timer);
  }, [onClose]);

  return (
    <div
      className={
        inline
          ? "flex"
          : "pointer-events-none fixed inset-x-0 top-20 z-40 flex justify-center px-4 lg:top-24"
      }
    >
      <div
        role="status"
        className={`pointer-events-auto flex w-full ${inline ? "items-center px-4 py-4.5" : "max-w-[480px] items-start p-4"} gap-3 rounded-card border border-line bg-surface shadow-[0_12px_24px_-4px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]`}
      >
        <span
          aria-hidden="true"
          className={`grid size-8 shrink-0 place-items-center rounded-full ${inline ? "bg-success-tint text-success" : "bg-success-fill text-on-fill"}`}
        >
          <CircleCheckIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="leading-5 font-bold text-ink">{title}</p>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">{body}</p>
        </div>
        <button
          type="button"
          aria-label={closeLabel}
          onClick={onClose}
          className={`-me-1 grid size-10 shrink-0 place-items-center rounded-control hover:bg-surface-muted ${inline ? "text-link" : "-mt-1 text-ink-muted"} ${FOCUS_RING}`}
        >
          <CloseIcon className="size-5" />
        </button>
      </div>
    </div>
  );
}
