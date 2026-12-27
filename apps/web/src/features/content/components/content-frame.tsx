import { NavLink } from "react-router";
import {
  BellIcon,
  BookOpenIcon,
  ClockIcon,
  GlobeIcon,
  ListChecksIcon,
  PencilIcon,
  PlayIcon,
  SettingsIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { useI18n } from "@/shared/i18n/locale-data";

// The frame of the content admin's pages (tibyan v2, "content admin": the sidebar of every frame,
// and "Navigation drawer open" on phones): "Content workspace" over "Child World CMS · ages 6–14",
// then its 8 pages. The same pattern as the platform admin's sidebar. Each page leads to its own
// page once it is built; until then its row is drawn as designed and does nothing.

export const CONTENT_PAGES = [
  { key: "content", path: "content", Icon: BookOpenIcon },
  { key: "planets", path: "planets-content", Icon: GlobeIcon },
  { key: "placement", path: "placement", Icon: ListChecksIcon },
  { key: "story", path: "building-a-story", Icon: PlayIcon },
  { key: "drafts", path: "drafts", Icon: PencilIcon },
  { key: "inReview", path: "in-review", Icon: ClockIcon },
  { key: "notifications", path: "notifications", Icon: BellIcon },
  // Settings, as the reviewer's, in place of Ola's Admin profile (Mousa, 2026-12-27)
  { key: "settings", path: "profile", Icon: SettingsIcon },
] as const;

type PageKey = (typeof CONTENT_PAGES)[number]["key"];

/** The content admin's pages that are built; the others come with their steps. */
const BUILT: ReadonlySet<PageKey> = new Set([
  "settings",
  "content",
  "planets",
  "placement",
  "story",
  "drafts",
  "inReview",
  "notifications",
]);

const ROW = `relative flex min-h-14 w-full items-center gap-3 rounded-control px-3 py-2 text-start ${FOCUS_RING}`;

/**
 * Content workspace sidebar: the workspace's name over its scope, then the pages (56px rows 8px
 * apart, radius/md, 12px between the icon and Body). The current page is a secondary pill with a
 * 3px primary bar at its start. A divider sits under the name. On tablets
 * (17 · Tablet 1024, up to 1279px) it is a rail of the icons alone, their names kept for screen readers.
 */
export function ContentSidebar({ inDrawer = false }: { inDrawer?: boolean }) {
  // Only the page's own sidebar becomes a rail; the drawer keeps the names.
  const rail = !inDrawer;
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin;

  return (
    <div className={`flex flex-col ${inDrawer ? "gap-4" : "gap-2"}`}>
      <div
        className={`flex flex-col border-b border-line px-3 ${inDrawer ? "pb-4" : "pb-3 md:max-xl:hidden"}`}
      >
        <span className="leading-6 font-bold text-ink">{t.workspace}</span>
        <span className="text-sm leading-[22px] font-medium text-ink-muted">{t.workspaceSub}</span>
      </div>
      <nav aria-label={t.pagesLabel}>
        <ul className="flex flex-col gap-2">
          {CONTENT_PAGES.map(({ key, path, Icon }) => (
            <li key={key}>
              {BUILT.has(key) ? (
                <NavLink
                  to={`/${locale}/admin/${path}`}
                  className={({ isActive }) =>
                    [
                      ROW,
                      rail ? "md:max-xl:justify-center md:max-xl:px-0" : "",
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
                      <span className={rail ? "md:max-xl:sr-only" : undefined}>{t.pages[key]}</span>
                    </>
                  )}
                </NavLink>
              ) : (
                <button
                  type="button"
                  aria-disabled="true"
                  className={`${ROW} leading-6 font-medium text-ink ${rail ? "md:max-xl:justify-center md:max-xl:px-0" : ""}`}
                >
                  <Icon className="size-6 shrink-0 text-ink-muted" />
                  <span className={rail ? "md:max-xl:sr-only" : undefined}>{t.pages[key]}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
