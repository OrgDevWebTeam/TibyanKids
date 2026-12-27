import "./landing.css";
import "./sections.css";
import { type RefObject, useEffect, useRef } from "react";
import { NightSky } from "@/shared/components/night-sky";
import { fill } from "@/shared/utils/auth-rules";
import { useI18n } from "@/shared/i18n/locale-data";
import { type Theme, useThemeChoice } from "@/shared/utils/theme";
import { AgeHomes } from "@/features/landing/components/age-homes";
import { AGES, ageRange } from "@/features/landing/utils/ages";
import { Faq } from "@/features/landing/components/faq";
import { GettingStarted, Safety } from "@/features/landing/components/getting-started";
import { ParentView } from "@/features/landing/components/parent-view";
import { Plans } from "@/features/landing/components/plans";
import { Worlds } from "@/features/landing/components/worlds";
import { prefersReducedMotion, Header } from "@/features/landing/components/landing-header";
import { useScrollState, useSectionLinks, Rail } from "@/features/landing/components/landing-rail";
import { Hero } from "@/features/landing/components/landing-hero";
import { Footer } from "@/features/landing/components/landing-footer";

// G01, the public landing page, from the designer's file "landing page" (27/12). Not built
// from the file, on purpose: its example prices (the plans come from the API), and the footer's
// Company column and Help centre (Osama, 27/12). Its contact details are the ones saved in Settings.

/**
 * Sections and cards rise in as they scroll into view (at once with reduced motion). Looked for
 * again after a language switch, so a card the new language draws afresh is never left hidden.
 */
function useReveal(root: RefObject<HTMLElement | null>, locale: string) {
  useEffect(() => {
    const items = root.current?.querySelectorAll<HTMLElement>(".lp-reveal:not([data-in])") ?? [];
    if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
      items.forEach((item) => item.setAttribute("data-in", ""));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-in", "");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [root, locale]);
}

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.landing;
  const rootRef = useRef<HTMLDivElement>(null);
  // Dark until the visitor chooses, as in the design
  const [choice, setTheme] = useThemeChoice();
  const theme: Theme = choice === "system" ? "dark" : choice;
  const { current, goingUp, scrolling } = useScrollState(rootRef);
  useReveal(rootRef, locale);
  useSectionLinks();
  const range = ageRange(locale, t, AGES);

  return (
    // The whole page follows the mode; the opening and the child's screens stay dark in both.
    <div ref={rootRef} className="landing" data-theme={theme === "dark" ? "dark" : undefined}>
      <title>{fill(t.metaTitle, { brand: dict.meta.title, range })}</title>
      <meta name="description" content={fill(t.metaDesc, { range })} />
      <NightSky className="lp-sky" scroll="page" theme={theme} />
      <div className="lp-top-progress" aria-hidden="true">
        <span />
      </div>
      <a className="lp-skip" href="#lp-main">
        {t.skip}
      </a>
      <Header t={t} theme={theme} onThemeChange={setTheme} current={current} />
      <Rail t={t} current={current} goingUp={goingUp} scrolling={scrolling} />
      <main id="lp-main">
        <Hero t={t} />
        <Worlds />
        <AgeHomes />
        <ParentView />
        <GettingStarted />
        <Safety />
        <Plans />
        <Faq />
      </main>
      <Footer t={t} theme={theme} />
    </div>
  );
}
