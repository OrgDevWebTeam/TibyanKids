import { buttonClasses, CloseIcon, MenuIcon, MoonIcon, SunIcon } from "@tibyan/ui";
import { useEffect, useId, useState } from "react";
import { Link, useLocation } from "react-router";
import { useI18n } from "@/shared/i18n/locale-data";
import { homeOf } from "@/shared/session/area-access";
import { useSession } from "@/shared/session/session-store";
import { type Theme } from "@/shared/utils/theme";
import { LOGOS } from "@/shared/utils/brand-logos";
import { LanguageSwitcher } from "./language-switcher";

const ICON_BUTTON =
  "grid size-11 place-items-center rounded-control text-on-secondary hover:bg-background focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * Top bar on every page (Navigation/Website header): the logo as a home link (the landing page,
 * or with a session the dashboard, the staff's pages or the child's day), the language
 * switcher (X01) and, for a visitor without a session, "Log in" and "Start free". On phones the
 * switcher and the actions sit behind a menu button. The design's page links (Programs, How it
 * works, Pricing, About) come with their pages. The logo follows the page's colour mode, and a page
 * with both modes gives `onThemeChange`: then a button switches them.
 */
export function SiteHeader({
  theme,
  onThemeChange,
}: {
  theme: Theme;
  onThemeChange?: ((theme: Theme) => void) | undefined;
}) {
  const { dict, locale } = useI18n();
  const session = useSession();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const logo = LOGOS[theme][locale];
  const home =
    session.status !== "signed-in" ? "" : session.activeChild ? "/today" : `/${homeOf(session)}`;

  // A new page closes the phone menu.
  useEffect(() => setMenuOpen(false), [pathname]);

  const switcher = <LanguageSwitcher current={locale} label={dict.languageSwitcher.label} />;
  const actions = session.status !== "signed-in" && (
    <>
      <Link to={`/${locale}/sign-in`} className={buttonClasses("ghost")}>
        {dict.header.logIn}
      </Link>
      <Link to={`/${locale}/sign-up`} className={buttonClasses("primary")}>
        {dict.header.startFree}
      </Link>
    </>
  );

  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex w-full max-w-[73.75rem] items-center justify-between gap-4 px-4 py-3 sm:px-6">
        {/* The product name is the logo's text for screen readers. */}
        <Link to={`/${locale}${home}`} className="inline-flex">
          <img
            src={logo.src}
            alt={dict.meta.title}
            width={logo.width}
            height={logo.height}
            className="h-10 w-auto"
          />
        </Link>
        <div className="flex items-center gap-1 md:gap-4">
          <div className="hidden md:block">{switcher}</div>
          {onThemeChange && (
            <button
              type="button"
              aria-pressed={theme === "dark"}
              aria-label={dict.dashboard.darkMode}
              onClick={() => onThemeChange(theme === "dark" ? "light" : "dark")}
              className={ICON_BUTTON}
            >
              {theme === "dark" ? <SunIcon className="size-6" /> : <MoonIcon className="size-6" />}
            </button>
          )}
          {actions && <div className="hidden items-center gap-4 md:flex">{actions}</div>}
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            aria-label={menuOpen ? dict.header.closeMenu : dict.header.openMenu}
            onClick={() => setMenuOpen((open) => !open)}
            className={`${ICON_BUTTON} md:hidden`}
          >
            {menuOpen ? <CloseIcon className="size-6" /> : <MenuIcon className="size-6" />}
          </button>
        </div>
      </div>
      <div
        id={menuId}
        hidden={!menuOpen}
        className="flex flex-col gap-3 border-t border-line px-4 py-4 md:hidden"
      >
        {switcher}
        {actions}
      </div>
    </header>
  );
}
