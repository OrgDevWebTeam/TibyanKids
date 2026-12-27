import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import { LOGOS } from "@/shared/utils/brand-logos";
import { LOCALES, LOCALE_NAMES, textDirection } from "@/shared/i18n/config";
import { useI18n } from "@/shared/i18n/locale-data";
import { localizedPath } from "@/shared/i18n/paths";
import { rememberLocale } from "@/shared/i18n/preferred-locale";
import { signOut } from "@/shared/session/session-store";
import { childPage } from "@/shared/utils/child-address";
import {
  BellIcon,
  CalendarIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  CloseIcon,
  CreditCardIcon,
  EyeIcon,
  GlobeIcon,
  LockIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  PlusIcon,
  QrCodeIcon,
  RocketIcon,
  ShieldCheckIcon,
  SunIcon,
  UserIcon,
  UsersIcon,
} from "./dashboard-icons";
import { type Theme } from "@/shared/utils/theme";

// The frame of every dashboard page (Figma "Parent Dashboard", section 0: PD/Top bar and
// PD/Sidebar, and "tibyan v2"), in the design's sizes. The design system has no glass tokens yet, so the glass uses
// surface and sheen.

export const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

// color/glass/fill, border and shadow: the pills of the top bar.
// Every pill of the top bar can be pressed: the ghost states (action/ghostHover, then ghostPressed).
const GLASS =
  "border border-[color-mix(in_srgb,var(--tibyan-sheen)_60%,transparent)] bg-surface/70 shadow-[0_2px_8px_color-mix(in_srgb,var(--tibyan-shadow)_12%,transparent)] backdrop-blur-md hover:bg-background active:bg-secondary";

/** The states of a row one can press (sidebar, menus): action/ghostHover, then action/ghostPressed. */
export const ROW_STATES = "hover:bg-background active:bg-secondary";

// The phone menu's pills: a 1.5px border/default on the surface.
const OUTLINE =
  "border-[1.5px] border-[var(--tibyan-border)] bg-surface hover:bg-background active:bg-secondary";

/** A row of the chosen child's menu (Child menu): 44px, radius/md, 12px, a 20px icon, Body Small. */
const CHILD_MENU_ITEM = `flex h-11 w-full items-center gap-3 rounded-control px-3 text-start text-sm leading-[22px] font-medium ${FOCUS_RING}`;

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

type ThemeProps = { theme: Theme; onThemeChange: (theme: Theme) => void };

/** Theme toggle: the moon in light mode, the sun in dark mode. */
function ThemeToggle({ theme, onThemeChange, look = "glass" }: ThemeProps & { look?: PillStyle }) {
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
const BARE_ON_PHONE = `grid size-10 shrink-0 place-items-center rounded-full text-primary ${ROW_STATES} ${FOCUS_RING}`;

/** The globe's light circle in the family's phone top bar, as the profile's. */
const COMPACT_GLOBE = "bg-secondary";

/** The family's bell: bare on phones, the glass circle on desktop. */
const GLASS_ON_DESKTOP =
  "lg:border lg:border-[color-mix(in_srgb,var(--tibyan-sheen)_60%,transparent)] lg:bg-surface/70 lg:shadow-[0_2px_8px_color-mix(in_srgb,var(--tibyan-shadow)_12%,transparent)] lg:backdrop-blur-md lg:hover:bg-background lg:active:bg-secondary";

export const FAMILY_BELL_LOOK = `${BARE_ON_PHONE} lg:size-12 ${GLASS_ON_DESKTOP}`;

function QuietBell() {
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

type TopBarProps = ThemeProps & {
  parentName?: string;
  /** Opens the sidebar on phones. */
  onOpenMenu: () => void;
  menuId: string;
  /** Where the logo leads, under the language: the area's home. */
  homePath?: string;
  /** The bell with its dropdown (BELL_LOOK); missing where the area has no inbox. */
  bell?: ReactNode;
  /** The account's own page, opened from its name in the menu; missing while the area has none. */
  profilePath?: string;
  /** The console's name after the logo (Platform Admin: "Child World · Admin console"). */
  areaLabel?: string;
  /** The area's shorter name on tablets (up to 1279px), where a design has one. */
  areaLabelShort?: string;
  /** The staff role's chip before the profile (Platform Admin: "Role: Platform Admin"). */
  roleLabel?: string;
  /**
   * The family's phone top bar (Dashboard · Mobile): the globe in a light circle, and the menu
   * bare. The page gives the bell FAMILY_BELL_LOOK.
   */
  familyPhone?: boolean;
};

/**
 * PD/Top bar. Desktop: 72px, the logo (back to the dashboard home), the language switch, the
 * theme toggle, notifications and the profile menu. Phone: 64px, the menu button, the logo, the
 * language, notifications and the profile.
 */
export function ParentTopBar({
  parentName,
  bell,
  theme,
  onThemeChange,
  onOpenMenu,
  menuId,
  homePath = "dashboard",
  profilePath,
  areaLabel,
  areaLabelShort,
  roleLabel,
  familyPhone,
}: TopBarProps) {
  const { dict, locale } = useI18n();
  const logo = LOGOS[theme][locale];

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/80 backdrop-blur-xl">
      <div className="flex h-16 items-center gap-3 px-4 lg:h-18 lg:gap-2 lg:px-8">
        <button
          type="button"
          aria-label={dict.header.openMenu}
          aria-haspopup="dialog"
          aria-controls={menuId}
          onClick={onOpenMenu}
          className={`lg:hidden ${familyPhone ? BARE_ON_PHONE : `grid size-10 shrink-0 place-items-center rounded-full text-primary ${GLASS} ${FOCUS_RING}`}`}
        >
          <MenuIcon className="size-4" />
        </button>
        <Link to={`/${locale}/${homePath}`} className={`inline-flex rounded-control ${FOCUS_RING}`}>
          <img
            src={logo.src}
            alt={dict.meta.title}
            width={logo.width}
            height={logo.height}
            className="h-8 w-auto"
          />
        </Link>
        {areaLabel && (
          <span className="hidden items-center gap-3 lg:flex">
            <span aria-hidden="true" className="h-6 w-px bg-line" />
            <span className="text-sm leading-[22px] font-medium text-ink-muted">
              {areaLabelShort ? (
                <>
                  <span className="xl:hidden">{areaLabelShort}</span>
                  <span className="max-xl:hidden">{areaLabel}</span>
                </>
              ) : (
                areaLabel
              )}
            </span>
          </span>
        )}
        <span className="flex-1" />
        <div
          className={
            homePath === "admin"
              ? "hidden items-center gap-2 md:flex"
              : "hidden items-center gap-2 lg:flex"
          }
        >
          <LanguagePill />
          <ThemeToggle theme={theme} onThemeChange={onThemeChange} />
        </div>
        {/* The family's phone top bar has the globe too (Dashboard · Mobile); the theme stays in
            the menu. */}
        {familyPhone && (
          <div className="lg:hidden">
            <LanguagePill compact />
          </div>
        )}
        {bell ?? <QuietBell />}
        {roleLabel && (
          <span
            className={`hidden h-10 items-center gap-2 rounded-full bg-secondary px-4 text-sm leading-5 font-bold text-on-secondary ${homePath === "admin" ? "md:inline-flex" : "lg:inline-flex"}`}
          >
            <ShieldCheckIcon className="size-4 shrink-0 text-primary" />
            {roleLabel}
          </span>
        )}
        <span aria-hidden="true" className="mx-2 hidden h-8 w-px bg-line lg:block" />
        <AccountMenu name={parentName} profilePath={profilePath} bareOnPhone={familyPhone} />
      </div>
    </header>
  );
}

/** The account's menu: its own profile, where the area has one, then Log out. */
function AccountMenu({
  name,
  profilePath,
  bareOnPhone,
}: {
  name?: string;
  profilePath?: string;
  /** The family's phone top bar: the avatar alone, no glass ring (Dashboard · Mobile). */
  bareOnPhone?: boolean;
}) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard;
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Escape or a click outside closes the menu; Escape puts focus back on its button.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function logOut() {
    signOut();
    void navigate(`/${locale}/sign-in`);
  }

  // The account's initials and name; an older account without a name shows the page's name.
  const owner = (
    <>
      {name ? <Avatar name={name} size="top" letters={2} /> : <UserIcon className="m-1.5 size-5" />}
      <bdi className="min-w-0 flex-1 truncate leading-6 font-bold text-ink">
        {name ?? t.parentPages.parentProfile}
      </bdi>
    </>
  );

  return (
    <div ref={wrapper} className="relative">
      {/* Profile menu: a 48px glass pill with the 32px avatar, the name and a chevron. */}
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex h-10 items-center gap-2 rounded-full p-1 lg:h-12 lg:pe-4 ${bareOnPhone ? GLASS_ON_DESKTOP : GLASS} ${FOCUS_RING}`}
      >
        {name ? (
          <Avatar name={name} size="top" letters={2} />
        ) : (
          <UsersIcon className="m-1.5 size-5 text-ink-muted" />
        )}
        <span className="sr-only">{t.accountMenu}</span>
        <bdi
          className={
            name ? "hidden max-w-40 truncate leading-6 font-bold text-ink lg:inline" : "sr-only"
          }
        >
          {/* The first name in the top bar, the full name inside the menu, as in "tibyan v2". */}
          {name?.trim().split(/\s+/)[0]}
        </bdi>
        <ChevronDownIcon
          className={`hidden size-4 text-ink-muted transition-transform lg:block ${open ? "rotate-180" : ""}`}
        />
      </button>
      {/* Profile menu ("tibyan v2", States · Profile menu open): 240px, 8px padding, 4px apart,
          card radius, Elevation/3. The parent's initials and name, a divider, then Log out in the
          error colour (44px, radius/md, a 20px icon, Body Small). */}
      <div
        id={menuId}
        hidden={!open}
        className="absolute end-0 top-full z-40 mt-2 flex w-60 flex-col gap-1 rounded-card border border-line bg-surface p-2 shadow-[0_12px_24px_-4px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]"
      >
        {(name || profilePath) && (
          <>
            {profilePath ? (
              <Link
                to={`/${locale}/${profilePath}`}
                onClick={() => setOpen(false)}
                className={`flex min-h-12 items-center gap-3 rounded-control px-3 py-2 ${ROW_STATES} ${FOCUS_RING}`}
              >
                {owner}
                {name && <span className="sr-only">{t.parentPages.parentProfile}</span>}
              </Link>
            ) : (
              <div className="flex min-h-12 items-center gap-3 px-3 py-2">{owner}</div>
            )}
            <div aria-hidden="true" className="h-px bg-line" />
          </>
        )}
        <button
          type="button"
          onClick={logOut}
          className={`flex h-11 w-full items-center gap-3 rounded-control px-3 text-start text-sm leading-[22px] font-medium text-danger ${ROW_STATES} ${FOCUS_RING}`}
        >
          <LogOutIcon />
          {t.logOut}
        </button>
      </div>
    </div>
  );
}

/** A child in the sidebar: the page works out the details line ("Age 7"). */
export type SidebarChild = {
  id: string;
  name: string;
  details: string;
  photo?: string;
  /** The family's plan has no place for this child: the row shows a lock and opens nothing. */
  locked?: boolean;
};

type SidebarProps = {
  kids: SidebarChild[];
  selectedId?: string;
  onSelect: (childId: string) => void;
  /** Child menu → QR code: the page shows the child's sign-in QR. */
  onShowQr?: (child: SidebarChild) => void;
  /** The way to the plans, when the plan has no place for another child: its label. */
  subscribe?: string | undefined;
};

/** The family's own pages under the children, with their design icons (secondary, 24px). */
const PARENT_PAGES = [
  { key: "sessions", path: "dashboard/sessions", Icon: CalendarIcon },
  { key: "notifications", path: "dashboard/notifications", Icon: BellIcon },
  { key: "report", path: "dashboard/report", Icon: CircleAlertIcon },
  { key: "subscription", path: "dashboard/subscription", Icon: CreditCardIcon },
  { key: "parentProfile", path: "dashboard/parent-profile", Icon: UserIcon },
] as const;

const PARENT_PAGE_ROW = `flex min-h-14 w-full items-center gap-3 rounded-control px-3 py-2 text-start ${FOCUS_RING}`;

/**
 * Sessions, Notifications, Report, Subscription and Parent profile (PD/Sidebar items:
 * 56px, radius/md, 8px by 12px, 12px between the icon and Body). The current page is a
 * secondary pill with a 3px primary bar at its start, a bold label and a brand icon (Item ·
 * Sessions, State Current).
 */
function ParentPages() {
  const { dict, locale } = useI18n();
  const t = dict.dashboard;

  return (
    <nav aria-label={t.parentPagesLabel}>
      <ul className="flex flex-col gap-1">
        {PARENT_PAGES.map(({ key, path, Icon }) => (
          <li key={key}>
            <NavLink
              to={`/${locale}/${path}`}
              className={({ isActive }) =>
                [
                  PARENT_PAGE_ROW,
                  "relative",
                  isActive
                    ? "bg-secondary leading-5 font-bold text-on-secondary before:absolute before:start-0 before:h-6 before:w-[3px] before:rounded-full before:bg-primary"
                    : `leading-6 font-medium text-ink ${ROW_STATES}`,
                ].join(" ")
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`size-6 shrink-0 ${isActive ? "text-primary" : "text-ink-muted"}`}
                  />
                  {t.parentPages[key]}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A child the plan has no place for: nothing to press, only who it is and why. */
function LockedChild({ child }: { child: SidebarChild }) {
  const { dict } = useI18n();
  return (
    <li className="flex h-15 items-center gap-3 rounded-2xl border-[1.5px] border-transparent px-3 py-1 text-ink-muted">
      <span className="shrink-0 opacity-60">
        <Avatar name={child.name} size="sidebar" photo={child.photo} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <bdi className="max-w-full self-start truncate leading-6 font-bold">{child.name}</bdi>
        <span className="text-caption">{dict.planLimit.childLocked}</span>
      </span>
      <LockIcon className="size-5 shrink-0" />
    </li>
  );
}

/**
 * PD/Sidebar's content: the children youngest first, the chosen child's menu open under its card,
 * "Add child" (only that, before the family has a child), a divider, then the family's pages.
 * A child's photo and name open that child's dashboard (Osama, 14/12); the arrow opens and folds
 * the menu, and on another child chooses them on the same page.
 */
export function ParentSidebar({ kids, selectedId, onSelect, onShowQr, subscribe }: SidebarProps) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard;
  // The chosen child's menu: open on arrival (the design's Child menu open); then only the arrow
  // opens and folds it (Osama, 14/12). Choosing a child by their name leaves it folded.
  const [menuOpen, setMenuOpen] = useState(true);

  function press(childId: string) {
    if (childId === selectedId) {
      setMenuOpen((open) => !open);
      return;
    }
    onSelect(childId);
    setMenuOpen(true);
  }

  return (
    <div className="flex flex-col gap-1">
      <nav aria-label={t.childrenLabel} className="flex flex-col gap-1">
        <div className="flex h-10 items-center gap-2 px-3 text-ink-muted">
          <UsersIcon />
          <span className="flex-1 leading-6 font-bold">{t.children}</span>
          {kids.length > 0 && <span className="text-caption">{t.byAge}</span>}
        </div>

        <ul className="flex flex-col gap-1 empty:hidden">
          {kids.map((child) => {
            const selected = child.id === selectedId;
            if (child.locked) return <LockedChild key={child.id} child={child} />;
            return (
              <li key={child.id} className="flex flex-col gap-1">
                <div
                  className={[
                    "flex h-15 w-full items-center gap-1 rounded-2xl border-[1.5px] p-1",
                    selected ? "border-primary bg-secondary" : `border-transparent ${ROW_STATES}`,
                  ].join(" ")}
                >
                  <Link
                    to={childPage(locale, "", child.id)}
                    aria-current={selected ? "true" : undefined}
                    // The name only opens the child's dashboard: their menu opens from the arrow.
                    onClick={() => {
                      if (!selected) setMenuOpen(false);
                    }}
                    className={`flex h-full min-w-0 flex-1 items-center gap-3 rounded-xl px-2 text-start ${FOCUS_RING}`}
                  >
                    <Avatar name={child.name} size="sidebar" photo={child.photo} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <bdi
                        className={`max-w-full self-start truncate leading-6 font-bold ${selected ? "text-link" : "text-ink"}`}
                      >
                        {child.name}
                      </bdi>
                      <span className="text-caption text-ink-muted">
                        {child.details}
                        {selected && ` · ${t.selected}`}
                      </span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    aria-label={t.childMenu.replace("{name}", child.name)}
                    aria-expanded={selected ? menuOpen : false}
                    onClick={() => press(child.id)}
                    className={`grid size-10 shrink-0 place-items-center rounded-xl text-ink-muted ${FOCUS_RING}`}
                  >
                    <ChevronDownIcon
                      className={`size-4 transition-transform motion-reduce:transition-none ${selected && menuOpen ? "rotate-180" : ""}`}
                    />
                  </button>
                </div>
                {selected && menuOpen && (
                  <ul className="flex flex-col gap-1 rounded-2xl border border-line bg-background p-1">
                    {/* QR code ("tibyan v2", Child menu) opens the child's sign-in QR
                        (docs/contracts/child-login.md). Enter child interface opens the child's
                        PIN screen (FE-06) on the profile picker. */}
                    <li>
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => onShowQr?.(child)}
                        className={`${CHILD_MENU_ITEM} text-ink ${ROW_STATES}`}
                      >
                        <QrCodeIcon className="size-5 shrink-0 text-ink-muted" />
                        {t.qrCode}
                      </button>
                    </li>
                    <li>
                      <NavLink
                        to={childPage(locale, "profile", child.id)}
                        className={({ isActive }) =>
                          [
                            "relative",
                            CHILD_MENU_ITEM,
                            // Active: the violet tint, a 3px primary bar at its start, and the
                            // label and icon in brand.
                            isActive
                              ? "bg-secondary text-link before:absolute before:start-0 before:h-5 before:w-[3px] before:rounded-[2px] before:bg-primary"
                              : `text-ink ${ROW_STATES}`,
                          ].join(" ")
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <EyeIcon
                              className={`size-5 shrink-0 ${isActive ? "text-link" : "text-ink-muted"}`}
                            />
                            {t.viewProfile}
                          </>
                        )}
                      </NavLink>
                    </li>
                    <li>
                      <Link
                        to={`/${locale}/child-pin`}
                        state={{ childId: child.id }}
                        className={`${CHILD_MENU_ITEM} text-ink ${ROW_STATES}`}
                      >
                        <RocketIcon className="size-5 shrink-0 text-ink-muted" />
                        {t.enterChildInterface}
                      </Link>
                    </li>
                  </ul>
                )}
              </li>
            );
          })}
        </ul>

        <Link
          to={`/${locale}/dashboard/${subscribe ? "subscription/plans" : "add-child"}`}
          className={`flex h-12 items-center gap-2 rounded-2xl border-[1.5px] border-dashed border-[var(--tibyan-border)] px-3 leading-6 font-bold text-link ${ROW_STATES} ${FOCUS_RING}`}
        >
          {!subscribe && <PlusIcon />}
          {subscribe ?? t.addChild}
        </Link>
      </nav>
      {/* Gap (12px), Divider (1px, border/subtle) and Gap, with the sidebar's 4px between rows. */}
      <div aria-hidden="true" className="my-4 h-px bg-line" />
      <ParentPages />
    </div>
  );
}

type DrawerProps = ThemeProps & {
  id: string;
  /** The menu's name for assistive tech; the family's says "Your children". */
  label?: string;
  open: boolean;
  onClose: () => void;
  /** Where the logo leads, under the language: the area's home, as in the top bar. */
  homePath?: string;
  children: ReactNode;
};

/**
 * The sidebar on phones (States · Mobile menu open), opened from the top bar's menu button: 320px,
 * Elevation/4; the logo and the close button, then the language switch and the theme toggle
 * (which have no room in the phone's top bar), then the sidebar. A modal dialog, so focus stays
 * inside and Escape closes it.
 */
export function SidebarDrawer({
  id,
  label,
  open,
  onClose,
  homePath = "dashboard",
  theme,
  onThemeChange,
  children,
}: DrawerProps) {
  const { dict, locale } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const logo = LOGOS[theme][locale];

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      id={id}
      aria-label={label ?? dict.dashboard.childrenLabel}
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-80 max-w-[85vw] bg-surface p-0 text-ink shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_4px_12px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)] lg:hidden"
    >
      {/* 16px around and between the rows. */}
      <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
        <div className="flex items-center gap-2">
          {/* Home, as in the top bar; already there, it only closes the menu. The product name is
              the logo's text for screen readers. */}
          <Link
            to={`/${locale}/${homePath}`}
            onClick={onClose}
            className={`inline-flex min-h-11 items-center rounded-control ${FOCUS_RING}`}
          >
            <img
              src={logo.src}
              alt={dict.meta.title}
              width={logo.width}
              height={logo.height}
              className="h-[21px] w-auto"
            />
          </Link>
          <span className="flex-1" />
          <button
            type="button"
            aria-label={dict.header.closeMenu}
            onClick={onClose}
            className={`grid size-12 shrink-0 place-items-center rounded-full text-ink ${OUTLINE} ${FOCUS_RING}`}
          >
            <CloseIcon />
          </button>
        </div>
        <div className="flex items-center gap-4">
          <LanguagePill look="outline" />
          <ThemeToggle theme={theme} onThemeChange={onThemeChange} look="outline" />
        </div>
        {/* PD/Sidebar inside the menu: 24px above and below, 16px at the sides. */}
        <div className="px-4 py-6">{children}</div>
      </div>
    </dialog>
  );
}
