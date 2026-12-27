import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { LOGOS } from "@/shared/utils/brand-logos";
import { useI18n } from "@/shared/i18n/locale-data";
import { signOut } from "@/shared/session/session-store";
import {
  ChevronDownIcon,
  LogOutIcon,
  MenuIcon,
  ShieldCheckIcon,
  UserIcon,
  UsersIcon,
} from "./dashboard-icons";
import {
  FOCUS_RING,
  GLASS,
  ROW_STATES,
  Avatar,
  LanguagePill,
  type ThemeProps,
  ThemeToggle,
  BARE_ON_PHONE,
  GLASS_ON_DESKTOP,
  QuietBell,
} from "./frame-look";

// The frame of every dashboard page (Figma "Parent Dashboard", section 0: PD/Top bar and
// PD/Sidebar, and "tibyan v2"), in the design's sizes. The design system has no glass tokens yet, so the glass uses
// surface and sheen.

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
