import { useEffect, useRef } from "react";
import { Link } from "react-router";
import asiaHeroUrl from "@/assets/landing/asia-hero.webp";
import moonUrl from "@/assets/landing/moon.webp";
import shamHeroUrl from "@/assets/landing/sham-hero.webp";
import { NightSky } from "@/shared/components/night-sky";
import { fill } from "@/shared/utils/auth-rules";
import { ArrowIcon } from "@/features/landing/components/landing-art";
import { useI18n } from "@/shared/i18n/locale-data";
import { AGES, ageRange } from "@/features/landing/utils/ages";
import { type Text, prefersReducedMotion } from "./landing-header";
import { MOON_GONE } from "./landing-rail";

/**
 * The opening: Asia and Sham float over the top of a large moon, whose lower part is hidden by the
 * section's edge. Dark in both modes. As the page scrolls the moon sets behind that edge and the
 * girls stay; with reduced motion nothing moves.
 */
export function Hero({ t }: { t: Text }) {
  const { locale } = useI18n();
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      const height = document.getElementById("lp-hero")?.offsetHeight ?? 0;
      if (prefersReducedMotion() || !height) return;
      const leave = Math.min(1, Math.max(0, window.scrollY / (height * MOON_GONE)));
      stage.current?.style.setProperty("--lp-leave", leave.toFixed(4));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <section
      id="lp-hero"
      className="lp-night lp-hero"
      data-theme="dark"
      aria-labelledby="lp-hero-title"
    >
      <NightSky scroll="section" />
      <div className="lp-wrap">
        <div className="lp-hero-grid">
          <div className="lp-hero-copy">
            <h1 id="lp-hero-title">
              {t.hero.titleStart}
              <em>{t.hero.titleEm}</em>
            </h1>
            <p className="lp-hero-sub">{fill(t.hero.sub, { range: ageRange(locale, t, AGES) })}</p>
            <div className="lp-hero-ctas">
              <Link className="lp-btn lp-btn-fun" to={`/${locale}/sign-up`}>
                {t.start}
                <ArrowIcon className="lp-icon lp-flip" />
              </Link>
              <Link className="lp-btn lp-btn-secondary" to={`/${locale}/sign-in`}>
                {t.login}
              </Link>
            </div>
          </div>
          <div className="lp-hero-art" role="img" aria-label={fill(t.hero.alt, t.characters)}>
            <div ref={stage} className="lp-stage">
              <div className="lp-glow" />
              <div className="lp-moon">
                <img src={moonUrl} width={1061} height={1057} alt="" />
              </div>
              <figure className="lp-girl lp-asia">
                <span className="lp-girl-shadow" />
                <div className="lp-girl-float">
                  <img src={asiaHeroUrl} width={289} height={860} fetchPriority="high" alt="" />
                </div>
              </figure>
              <figure className="lp-girl lp-sham">
                <span className="lp-girl-shadow" />
                <div className="lp-girl-float">
                  <img src={shamHeroUrl} width={496} height={1455} fetchPriority="high" alt="" />
                </div>
              </figure>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
