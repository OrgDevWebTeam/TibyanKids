import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { Link } from "react-router";
import logoArUrl from "@/assets/auth/logo-white-ar.png";
import logoEnUrl from "@/assets/auth/logo-white-en.png";
import { GlobeIcon, VolumeIcon, VolumeOffIcon } from "@/shared/components/sign-in-icons";
import { LOCALE_NAMES } from "@/shared/i18n/config";
import { localizedPath } from "@/shared/i18n/paths";
import { rememberLocale } from "@/shared/i18n/preferred-locale";

type AuthHeaderProps = {
  home: string;
  muted: boolean;
  t: Dictionary["auth"];
  toggleMuted: () => void;
  pathname: string;
  otherLocale: "en" | "ar";
  search: string;
  hash: string;
};

/** The logo, the language, the theme and the sound. */
export function AuthHeader({
  home,
  muted,
  t,
  toggleMuted,
  pathname,
  otherLocale,
  search,
  hash,
}: AuthHeaderProps) {
  const { locale, dict } = useI18n();
  return (
    <header className="auth-top">
      {/* The logo goes home: the landing page (Osama, 13/12), or the account's own pages once the
            visitor is signed in (Osama, 14/12). */}
      <Link to={home ? `/${locale}/${home}` : `/${locale}`} className="auth-logo-link">
        <img
          className="auth-logo"
          src={locale === "ar" ? logoArUrl : logoEnUrl}
          alt={dict.meta.title}
          width={locale === "ar" ? 141 : 163}
          height={32}
        />
      </Link>
      <div className="auth-top-actions">
        <button
          type="button"
          className="auth-pill auth-pill-icon"
          aria-pressed={muted}
          aria-label={muted ? t.unmute : t.mute}
          onClick={toggleMuted}
        >
          {muted ? <VolumeOffIcon /> : <VolumeIcon />}
        </button>
        <Link
          to={localizedPath(pathname, otherLocale) + search + hash}
          hrefLang={otherLocale}
          aria-label={t.langAria}
          className="auth-pill"
          // Same page in the other language: stay where the visitor is.
          preventScrollReset
          onClick={() => rememberLocale(otherLocale)}
        >
          <GlobeIcon />
          <span lang={otherLocale}>{LOCALE_NAMES[otherLocale]}</span>
        </Link>
      </div>
    </header>
  );
}
