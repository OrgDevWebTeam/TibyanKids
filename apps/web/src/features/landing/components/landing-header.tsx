import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import logoArDarkUrl from "@/assets/landing/logo-ar-on-dark.webp";
import logoArLightUrl from "@/assets/landing/logo-ar-on-light.webp";
import logoEnDarkUrl from "@/assets/landing/logo-en-on-dark.webp";
import logoEnLightUrl from "@/assets/landing/logo-en-on-light.webp";
import { CloseIcon, MenuIcon, MoonIcon, SunIcon } from "@/features/landing/components/landing-art";
import { LOCALES, LOCALE_NAMES } from "@/shared/i18n/config";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { rememberLocale } from "@/shared/i18n/preferred-locale";
import type { Theme } from "@/shared/utils/theme";

// G01, the public landing page, from the designer's file "landing page" (27/12). Not built
// from the file, on purpose: its example prices (the plans come from the API), and the footer's
// Company column and Help centre (Osama, 27/12). Its contact details are the ones saved in Settings.

export type Text = Dictionary["landing"];

export const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The logo goes home; already on the landing page, that is back to the top. */
export function scrollToTop() {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/** The page's sections, in order: the header's links and the journey rail follow them. */
export const SECTIONS = [
  "lp-hero",
  "lp-worlds",
  "lp-ages",
  "lp-parents",
  "lp-how",
  "lp-safety",
  "lp-plans",
  "lp-faq",
] as const;
export type SectionId = (typeof SECTIONS)[number];

/** The sections in the header and its menu. */
const NAV = [
  ["lp-worlds", "worlds"],
  ["lp-ages", "ages"],
  ["lp-parents", "parents"],
  ["lp-plans", "plans"],
  ["lp-faq", "faq"],
] as const;

type HeaderProps = {
  t: Text;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  current?: SectionId;
};

/**
 * The header: clear at the very top, a soft blur once the opening passes under it, and past the
 * opening solid in the page's mode, with the logo to match. The language switch shows "ع" or "EN" on
 * narrow screens and the full name from 640px.
 */
export function Header({ t, theme, onThemeChange, current }: HeaderProps) {
  const { dict, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const other = LOCALES.find((candidate) => candidate !== locale) ?? locale;
  const solid = pastHero || open;
  const dark = theme === "dark" || !solid;
  const logo = dark
    ? { src: locale === "ar" ? logoArDarkUrl : logoEnDarkUrl }
    : { src: locale === "ar" ? logoArLightUrl : logoEnLightUrl };

  useEffect(() => {
    const update = () => {
      const hero = document.getElementById("lp-hero");
      const height = header.current?.offsetHeight ?? 0;
      // From the exact pixel where a link to the first section stops, or a fraction before it
      setPastHero(hero ? window.scrollY >= hero.offsetHeight - height - 1 : false);
      setScrolled(window.scrollY > 4);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      menuButton.current?.focus();
    };
    // The menu belongs to narrow screens: it closes when the full navigation shows.
    const wide = matchMedia("(min-width: 1180px)");
    const onWide = (event: MediaQueryListEvent) => event.matches && setOpen(false);
    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
    };
  }, [open]);

  const look = solid ? "lp-is-solid" : scrolled ? "lp-is-scrolled" : "";
  return (
    <header ref={header} className={`lp-header ${look}`} data-theme={dark ? "dark" : undefined}>
      <div className="lp-wrap lp-header-in">
        {/* Home: on this page it goes back to the top. */}
        <Link className="lp-logo" to={`/${locale}`} onClick={scrollToTop}>
          <img
            src={logo.src}
            width={locale === "ar" ? 833 : 1001}
            height={192}
            alt={dict.meta.title}
          />
        </Link>
        <nav className="lp-nav" aria-label={t.navLabel}>
          <ul>
            {NAV.map(([id, name]) => (
              <li key={id}>
                <a href={`#${id}`} aria-current={current === id ? "true" : "false"}>
                  {t.nav[name]}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="lp-actions">
          {/* The same page in the other language, at the same place on the page. */}
          <Link
            className="lp-icon-btn lp-lang"
            to={`/${other}`}
            lang={other}
            hrefLang={other}
            aria-label={t.langAria}
            preventScrollReset
            onClick={() => rememberLocale(other)}
          >
            <span className="lp-lang-short" aria-hidden="true">
              {t.langShort}
            </span>
            <span className="lp-lang-long" aria-hidden="true">
              {LOCALE_NAMES[other]}
            </span>
          </Link>
          <button
            type="button"
            className="lp-icon-btn"
            aria-pressed={theme === "dark"}
            aria-label={t.themeAria}
            onClick={() => onThemeChange(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <SunIcon /> : <MoonIcon />}
          </button>
          <Link className="lp-login" to={`/${locale}/sign-in`}>
            {t.login}
          </Link>
          <Link className="lp-btn lp-btn-fun lp-header-cta" to={`/${locale}/sign-up`}>
            {t.create}
          </Link>
          <button
            ref={menuButton}
            type="button"
            className="lp-icon-btn lp-menu-btn"
            aria-expanded={open}
            aria-controls="lp-mobile-nav"
            aria-label={t.menu}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>
      <nav
        id="lp-mobile-nav"
        className={open ? "lp-mobile-nav lp-open" : "lp-mobile-nav"}
        aria-label={t.navLabel}
      >
        {NAV.map(([id, name]) => (
          <a key={id} href={`#${id}`} onClick={() => setOpen(false)}>
            {t.nav[name]}
          </a>
        ))}
        <Link to={`/${locale}/sign-in`}>{t.login}</Link>
        <Link className="lp-btn lp-btn-fun" to={`/${locale}/sign-up`}>
          {t.createChild}
        </Link>
      </nav>
    </header>
  );
}
