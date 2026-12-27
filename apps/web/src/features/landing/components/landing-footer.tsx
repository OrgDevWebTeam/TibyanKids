import { Link } from "react-router";
import logoArDarkUrl from "@/assets/landing/logo-ar-on-dark.webp";
import logoArLightUrl from "@/assets/landing/logo-ar-on-light.webp";
import logoEnDarkUrl from "@/assets/landing/logo-en-on-dark.webp";
import logoEnLightUrl from "@/assets/landing/logo-en-on-light.webp";
import { fill } from "@/shared/utils/auth-rules";
import { ShieldIcon } from "@/features/landing/components/landing-art";
import { useI18n } from "@/shared/i18n/locale-data";
import type { Theme } from "@/shared/utils/theme";
import { AGES, ageRange } from "@/features/landing/utils/ages";
import { FooterLinks } from "@/features/landing/components/footer-links";
import { type Text, scrollToTop } from "./landing-header";

/** The foot of the landing page. */
export function Footer({ t, theme }: { t: Text; theme: Theme }) {
  const { dict, locale } = useI18n();
  const dark = theme === "dark";
  return (
    <footer className="lp-footer">
      <div className="lp-wrap">
        <div className="lp-foot-grid">
          <div className="lp-foot-brand">
            <Link className="lp-logo" to={`/${locale}`} onClick={scrollToTop}>
              <img
                src={
                  locale === "ar"
                    ? dark
                      ? logoArDarkUrl
                      : logoArLightUrl
                    : dark
                      ? logoEnDarkUrl
                      : logoEnLightUrl
                }
                width={locale === "ar" ? 833 : 1001}
                height={192}
                alt={dict.meta.title}
                loading="lazy"
              />
            </Link>
            <p>{fill(t.footer.tag, { range: ageRange(locale, t, AGES) })}</p>
          </div>
          <nav aria-label={t.footer.explore}>
            <h3>{t.footer.explore}</h3>
            <ul>
              <li>
                <a href="#lp-worlds">{t.nav.worlds}</a>
              </li>
              <li>
                <a href="#lp-ages">{t.nav.ages}</a>
              </li>
              <li>
                <a href="#lp-how">{t.nav.how}</a>
              </li>
            </ul>
          </nav>
          <FooterLinks />
        </div>
        <div className="lp-safety">
          <p>
            <ShieldIcon />
            <span>{t.footer.note}</span>
          </p>
          <p>{fill(t.footer.copy, { year: String(new Date().getFullYear()) })}</p>
          <p>
            {t.footer.quranText}{" "}
            <a href="https://tanzil.net" target="_blank" rel="noreferrer">
              {t.footer.tanzil}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
