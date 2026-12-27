import { GlobeIcon } from "@tibyan/ui";
import { Link, useLocation } from "react-router";
import { LOCALES, LOCALE_NAMES, textDirection, type Locale } from "@/shared/i18n/config";
import { localizedPath } from "@/shared/i18n/paths";
import { rememberLocale } from "@/shared/i18n/preferred-locale";

type LanguageSwitcherProps = {
  current: Locale;
  /** Accessible name for the control, in the current page language. */
  label: string;
};

/**
 * X01: opens the same page in the other language and remembers the choice. The same pill as on the
 * sign-in page and the dashboards: the globe, and the other language in its own script.
 */
export function LanguageSwitcher({ current, label }: LanguageSwitcherProps) {
  const { pathname, search, state } = useLocation();
  const others = LOCALES.filter((locale) => locale !== current);

  return (
    <nav aria-label={label}>
      <ul className="flex gap-3">
        {others.map((locale) => (
          <li key={locale}>
            <Link
              to={localizedPath(pathname, locale) + search}
              // What the page keeps in its history entry (the child of the PIN screen, the
              // teacher shown) comes along, as it is the same page.
              state={state}
              hrefLang={locale}
              // The same page in the other language: keep the scroll position.
              preventScrollReset
              onClick={() => rememberLocale(locale)}
              className="inline-flex h-12 items-center gap-2 rounded-full border-[1.5px] border-line bg-surface px-4 leading-6 font-bold text-ink hover:bg-background focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus active:bg-secondary"
            >
              <GlobeIcon className="size-5 shrink-0 text-primary" />
              <span lang={locale} dir={textDirection(locale)}>
                {LOCALE_NAMES[locale]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
