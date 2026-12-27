import { Link, useLocation } from "react-router";
import { LOCALES, LOCALE_NAMES, textDirection } from "@/shared/i18n/config";
import { useI18n } from "@/shared/i18n/locale-data";
import { localizedPath } from "@/shared/i18n/paths";
import { rememberLocale } from "@/shared/i18n/preferred-locale";
import { BellIcon, GlobeIcon, MoonIcon, SunIcon } from "./dashboard-icons";
import type { Theme } from "@/shared/utils/theme";

// The frame of every dashboard page (Figma "Parent Dashboard", section 0: PD/Top bar and
// PD/Sidebar, and "tibyan v2"), in the design's sizes. The design system has no glass tokens yet, so the glass uses
// surface and sheen.

export const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

// color/glass/fill, border and shadow: the pills of the top bar.
// Every pill of the top bar can be pressed: the ghost states (action/ghostHover, then ghostPressed).
export const GLASS =
  "border border-[color-mix(in_srgb,var(--tibyan-sheen)_60%,transparent)] bg-surface/70 shadow-[0_2px_8px_color-mix(in_srgb,var(--tibyan-shadow)_12%,transparent)] backdrop-blur-md hover:bg-background active:bg-secondary";

/** The states of a row one can press (sidebar, menus): action/ghostHover, then action/ghostPressed. */
export const ROW_STATES = "hover:bg-background active:bg-secondary";

// The phone menu's pills: a 1.5px border/default on the surface.
export const OUTLINE =
  "border-[1.5px] border-[var(--tibyan-border)] bg-surface hover:bg-background active:bg-secondary";

/** A row of the chosen child's menu (Child menu): 44px, radius/md, 12px, a 20px icon, Body Small. */
export const CHILD_MENU_ITEM = `flex h-11 w-full items-center gap-3 rounded-control px-3 text-start text-sm leading-[22px] font-medium ${FOCUS_RING}`;

type PillStyle = "glass" | "outline";

const PILL: Record<PillStyle, string> = { glass: GLASS, outline: OUTLINE };

/**
 * A child's first letter (PD/Sidebar), or the parent's initials (PD/Top bar: Avatar, Initials).
 * The design shows the child's photo when there is one, never a generated avatar. A zero-width
 * non-joiner keeps two Arabic initials from joining into a word.
 */
export function initials(name: string, count: 1 | 2): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, count)
    .map((word) => Array.from(word)[0]?.toUpperCase() ?? "")
    .join("‌");
}

// Sidebar: 36px with a 15px letter. Child header: 56px, 24px. Child Profile: 64px. Top bar: 32px,
// Caption. Child Profile's "Profile picture" line: 28px, Caption.
const AVATAR_SIZES = {
  sidebar: "size-9 text-[15px]",
  row: "size-12 text-xl",
  header: "size-14 text-2xl",
  profile: "size-20 text-[34px]",
  top: "size-8 text-caption",
  line: "size-7 text-caption",
};

export function Avatar({
  name,
  size,
  letters = 1,
  photo,
}: {
  name: string;
  size: keyof typeof AVATAR_SIZES;
  letters?: 1 | 2;
  /** The child's picture: their photo (an address only this page knows) or avatar (`childPicture`). */
  photo?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-secondary font-medium text-on-secondary ${AVATAR_SIZES[size]}`}
    >
      {photo ? (
        <img src={photo} alt="" className="size-full object-cover" />
      ) : (
        initials(name, letters)
      )}
    </span>
  );
}

/**
 * Language switch: the globe and the other language, in a pill. `compact` is the family's phone top
 * bar: the globe alone in a light 32px circle (as the profile's), in a 40px target, the language's
 * name for assistive tech.
 */
export function LanguagePill({ look = "glass", compact }: { look?: PillStyle; compact?: boolean }) {
  const { dict, locale } = useI18n();
  const { pathname, search, state } = useLocation();
  const other = LOCALES.find((item) => item !== locale) ?? locale;

  return (
    <nav aria-label={dict.languageSwitcher.label}>
      <Link
        to={localizedPath(pathname, other) + search}
        // Also the group session whose recording the teacher must upload before leaving
        state={
          pathname.startsWith("/" + locale + "/review/") ||
          pathname.endsWith("/teacher/sessions/group")
            ? state
            : undefined
        }
        hrefLang={other}
        // The same page in the other language: keep the scroll position.
        preventScrollReset
        onClick={() => rememberLocale(other)}
        className={
          compact
            ? `grid size-10 shrink-0 place-items-center rounded-full text-primary ${FOCUS_RING}`
            : `inline-flex h-12 items-center gap-2 rounded-full px-4 leading-6 font-bold text-ink ${PILL[look]} ${FOCUS_RING}`
        }
      >
        {/* The globe first in the page's direction; the name in its own language. */}
        {compact ? (
          <span className={`grid size-8 place-items-center rounded-full ${COMPACT_GLOBE}`}>
            <GlobeIcon className="size-5 shrink-0" />
          </span>
        ) : (
          <GlobeIcon className="size-5 shrink-0 text-primary" />
        )}
        <span lang={other} dir={textDirection(other)} className={compact ? "sr-only" : undefined}>
          {LOCALE_NAMES[other]}
        </span>
      </Link>
    </nav>
  );
}

export type ThemeProps = { theme: Theme; onThemeChange: (theme: Theme) => void };

/** Theme toggle: the moon in light mode, the sun in dark mode. */
export function ThemeToggle({
  theme,
  onThemeChange,
  look = "glass",
}: ThemeProps & { look?: PillStyle }) {
  const { dict } = useI18n();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      aria-pressed={dark}
      aria-label={dict.dashboard.darkMode}
      onClick={() => onThemeChange(dark ? "light" : "dark")}
      className={`grid size-12 shrink-0 place-items-center rounded-full text-primary ${PILL[look]} ${FOCUS_RING}`}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

/**
 * Notifications: a glass circle with the bell (40px on phones, 48px on desktop). The area's page
 * gives the bell its dropdown; an area without an inbox (the admin's) draws it and it does nothing.
 */
export const BELL_LOOK = `grid size-10 shrink-0 place-items-center rounded-full text-primary lg:size-12 ${GLASS} ${FOCUS_RING}`;

/** The family's phone top bar (Dashboard · Mobile): the menu and the bell bare, no circle. */
export const BARE_ON_PHONE = `grid size-10 shrink-0 place-items-center rounded-full text-primary ${ROW_STATES} ${FOCUS_RING}`;

/** The globe's light circle in the family's phone top bar, as the profile's. */
const COMPACT_GLOBE = "bg-secondary";

/** The family's bell: bare on phones, the glass circle on desktop. */
export const GLASS_ON_DESKTOP =
  "lg:border lg:border-[color-mix(in_srgb,var(--tibyan-sheen)_60%,transparent)] lg:bg-surface/70 lg:shadow-[0_2px_8px_color-mix(in_srgb,var(--tibyan-shadow)_12%,transparent)] lg:backdrop-blur-md lg:hover:bg-background lg:active:bg-secondary";

export const FAMILY_BELL_LOOK = `${BARE_ON_PHONE} lg:size-12 ${GLASS_ON_DESKTOP}`;

export function QuietBell() {
  const { dict } = useI18n();
  return (
    <button
      type="button"
      aria-disabled="true"
      aria-label={dict.dashboard.parentPages.notifications}
      className={`relative ${BELL_LOOK}`}
    >
      <BellIcon />
    </button>
  );
}
