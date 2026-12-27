import { Link, useLocation } from "react-router";
import greenUrl from "@/assets/dashboard/planet-green.webp";
import roseUrl from "@/assets/dashboard/planet-rose.webp";
import yellowUrl from "@/assets/child/planet-yellow.webp";
import violetUrl from "@/assets/dashboard/planet-blue.webp";
import planet6Url from "@/assets/child/planet6.webp";
import { GlobeIcon } from "./dashboard-icons";
import { LOCALES, LOCALE_NAMES, textDirection } from "@/shared/i18n/config";
import { useI18n } from "@/shared/i18n/locale-data";
import { localizedPath } from "@/shared/i18n/paths";
import { rememberLocale } from "@/shared/i18n/preferred-locale";
import "@/shared/styles/child-world.css";
import "@/shared/styles/child-pin.css";

// What the child's entry screens share (Figma "Child World · 6–8", sections 1 and 1c): the PIN and
// the expired link have the same five planets and the same simple nav bar.

/** decor/pic1–5, each with its soft glow behind it (child-pin.css). */
export function EntryPlanets() {
  return (
    <div aria-hidden="true">
      <span className="cw-pin-planet cw-pin-faith">
        <img src={roseUrl} alt="" />
      </span>
      <span className="cw-pin-planet cw-pin-quran">
        <img src={violetUrl} alt="" />
      </span>
      <span className="cw-pin-planet cw-pin-arabic">
        <img src={yellowUrl} alt="" />
      </span>
      <span className="cw-pin-planet cw-pin-manners">
        <img src={planet6Url} alt="" />
      </span>
      <span className="cw-pin-planet cw-pin-future">
        <img src={greenUrl} alt="" />
      </span>
    </div>
  );
}

/**
 * "Nav bar (simple · logo + language)": over the page, as it is over the frame's Content (z-10: over
 * the main's top padding too, so the language switch can be clicked). 56px high on desktops, 48 on
 * tablets and 44 on phones, with the logo at 80%.
 */
export const ENTRY_BAR =
  "absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-4 px-4 pt-5 tablet:px-10 tablet:pt-6 desktop:h-22 desktop:px-16 desktop:pt-8";

/** The language switch: the globe and the other language, in a glass pill. */
export function LanguagePill() {
  const { dict, locale } = useI18n();
  const { pathname, search, state } = useLocation();
  const other = LOCALES.find((item) => item !== locale) ?? locale;
  return (
    <nav aria-label={dict.languageSwitcher.label}>
      <Link
        to={localizedPath(pathname, other) + search}
        // The child of the PIN screen is in the history entry, so it comes along.
        state={state}
        hrefLang={other}
        onClick={() => rememberLocale(other)}
        className="group inline-flex min-h-11 items-center focus-visible:outline-none"
      >
        <span className="cw-pin-glass inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold group-focus-visible:outline-3 group-focus-visible:outline-offset-2 group-focus-visible:outline-focus tablet:h-12">
          <GlobeIcon className="size-5 shrink-0 text-primary" />
          <span lang={other} dir={textDirection(other)}>
            {LOCALE_NAMES[other]}
          </span>
        </span>
      </Link>
    </nav>
  );
}
