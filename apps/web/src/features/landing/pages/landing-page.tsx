import "./landing.css";
import "./sections.css";
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import asiaHeroUrl from "@/assets/landing/asia-hero.webp";
import logoArDarkUrl from "@/assets/landing/logo-ar-on-dark.webp";
import logoArLightUrl from "@/assets/landing/logo-ar-on-light.webp";
import logoEnDarkUrl from "@/assets/landing/logo-en-on-dark.webp";
import logoEnLightUrl from "@/assets/landing/logo-en-on-light.webp";
import moonUrl from "@/assets/landing/moon.webp";
import shamHeroUrl from "@/assets/landing/sham-hero.webp";
import { NightSky } from "@/shared/components/night-sky";
import { fill } from "@/shared/utils/auth-rules";
import {
  ArrowIcon,
  CloseIcon,
  MenuIcon,
  MoonIcon,
  Rocket,
  ShieldIcon,
  SunIcon,
} from "@/features/landing/components/landing-art";
import { LOCALES, LOCALE_NAMES } from "@/shared/i18n/config";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { rememberLocale } from "@/shared/i18n/preferred-locale";
import { type Theme, useThemeChoice } from "@/shared/utils/theme";
import { AgeHomes } from "@/features/landing/components/age-homes";
import { AGES, ageRange } from "@/features/landing/utils/ages";
import { Faq } from "@/features/landing/components/faq";
import { FooterLinks } from "@/features/landing/components/footer-links";
import { GettingStarted, Safety } from "@/features/landing/components/getting-started";
import { ParentView } from "@/features/landing/components/parent-view";
import { Plans } from "@/features/landing/components/plans";
import { Worlds } from "@/features/landing/components/worlds";

// G01, the public landing page, from the designer's file "landing page" (27/12). Not built
// from the file, on purpose: its example prices (the plans come from the API), and the footer's
// Company column and Help centre (Osama, 27/12). Its contact details are the ones saved in Settings.

type Text = Dictionary["landing"];

const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The logo goes home; already on the landing page, that is back to the top. */
function scrollToTop() {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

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

/** The page's sections, in order: the header's links and the journey rail follow them. */
const SECTIONS = [
  "lp-hero",
  "lp-worlds",
  "lp-ages",
  "lp-parents",
  "lp-how",
  "lp-safety",
  "lp-plans",
  "lp-faq",
] as const;
type SectionId = (typeof SECTIONS)[number];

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
function Header({ t, theme, onThemeChange, current }: HeaderProps) {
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

/**
 * How far down the page the visitor is (0 to 1), as --lp-progress on the page, for the progress
 * bar and the rail; the direction of the last scroll; and the section in the middle of the screen.
 * Written straight to the style, so scrolling never re-renders the page.
 */
function useScrollState(root: RefObject<HTMLElement | null>) {
  const [current, setCurrent] = useState<SectionId>();
  const [goingUp, setGoingUp] = useState(false);
  const [scrolling, setScrolling] = useState(false);

  useEffect(() => {
    let frame = 0;
    let lastY = window.scrollY;
    let rest = 0;
    const onFrame = () => {
      frame = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, window.scrollY / max));
      root.current?.style.setProperty("--lp-progress", progress.toFixed(4));
      if (Math.abs(window.scrollY - lastY) > 2) {
        setGoingUp(window.scrollY < lastY);
        lastY = window.scrollY;
      }
      setScrolling(true);
      window.clearTimeout(rest);
      rest = window.setTimeout(() => setScrolling(false), 180);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(onFrame);
    };
    onFrame();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(rest);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [root]);

  // The section crossing the middle of the screen is the current one.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setCurrent(entry.target.id as SectionId);
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    for (const id of SECTIONS) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, []);

  return { current, goingUp, scrolling };
}

/**
 * The section links (menu, rail, skip link and buttons) scroll to their section (smoothly, as in
 * the design) and move the keyboard there, without the browser's own jump: that one writes
 * "#section" into the address and makes a history entry, which the router then scrolled back to the
 * top. So the address stays the page's own. A "#section" typed into the address is dropped too.
 */
function useSectionLinks() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (event.defaultPrevented || event.button !== 0 || modified) return;
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
      const section = link && document.getElementById(link.hash.slice(1));
      if (!section) return;
      event.preventDefault();
      section.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
      // Focusable only while it holds the focus, so a click inside it later does not select it.
      if (!section.hasAttribute("tabindex")) {
        section.setAttribute("tabindex", "-1");
        section.addEventListener("blur", () => section.removeAttribute("tabindex"), { once: true });
      }
      section.focus({ preventScroll: true });
    };
    const onHashChange = () => {
      if (!window.location.hash) return;
      const { pathname, search } = window.location;
      window.history.replaceState(window.history.state, "", pathname + search);
    };
    document.addEventListener("click", onClick);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);
}

/**
 * The journey rail (from 1240px wide): a glass line with a dot per section and a rocket that
 * travels down the page with the visitor. Each dot sits where its section reaches the top.
 */
function Rail({
  t,
  current,
  goingUp,
  scrolling,
}: {
  t: Text;
  current?: SectionId;
  goingUp: boolean;
  scrolling: boolean;
}) {
  const rail = useRef<HTMLElement>(null);
  const [positions, setPositions] = useState<number[]>([]);
  const [passed, setPassed] = useState(0);
  const labels: Record<SectionId, string> = {
    "lp-hero": t.rail.hero,
    "lp-worlds": t.nav.worlds,
    "lp-ages": t.nav.ages,
    "lp-parents": t.nav.parents,
    "lp-how": t.rail.how,
    "lp-safety": t.rail.safety,
    "lp-plans": t.nav.plans,
    "lp-faq": t.nav.faq,
  };

  useEffect(() => {
    const layout = () => {
      const element = rail.current;
      if (!element || window.innerWidth < 1240) return;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const header = document.querySelector<HTMLElement>(".lp-header")?.offsetHeight ?? 0;
      const height = element.clientHeight;
      const pixels = SECTIONS.map((id) => {
        const section = document.getElementById(id);
        const top = section ? section.getBoundingClientRect().top + window.scrollY - header : 0;
        return Math.min(1, Math.max(0, top / max)) * height;
      });
      // Keep the dots at least one touch target apart.
      if (height >= (pixels.length - 1) * 44) {
        for (let i = 1; i < pixels.length; i++)
          pixels[i] = Math.max(pixels[i]!, pixels[i - 1]! + 44);
        pixels[pixels.length - 1] = Math.min(height, pixels[pixels.length - 1]!);
        for (let i = pixels.length - 2; i >= 0; i--)
          pixels[i] = Math.min(pixels[i]!, pixels[i + 1]! - 44);
      }
      setPositions(pixels.map((pixel) => pixel / height));
    };
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);

  // The dots the rocket has reached count as seen. Re-renders only when that count changes.
  useEffect(() => {
    let frame = 0;
    const onFrame = () => {
      frame = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, window.scrollY / max));
      setPassed(positions.filter((position) => progress + 0.002 >= position).length);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(onFrame);
    };
    onFrame();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, [positions]);

  const classes = ["lp-rail", goingUp ? "lp-up" : "", scrolling ? "lp-is-scrolling" : ""];

  return (
    <nav ref={rail} className={classes.join(" ")} aria-label={t.rail.label}>
      <div className="lp-rail-line" aria-hidden="true">
        <span />
      </div>
      <div className="lp-rail-track" aria-hidden="true">
        <span className="lp-rail-trail" />
        <span className="lp-rail-vehicle">
          <Rocket />
        </span>
      </div>
      <ol>
        {SECTIONS.map((id, index) => (
          <li
            key={id}
            className={index < passed ? "lp-is-passed" : undefined}
            style={{ "--pos": positions[index] ?? 0 } as CSSProperties}
          >
            <a href={`#${id}`} aria-current={current === id ? "true" : "false"}>
              <span className="lp-rail-tip">{labels[id]}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** How far down the opening the moon has gone: a little over half of its height. */
const MOON_GONE = 0.6;

/**
 * The opening: Asia and Sham float over the top of a large moon, whose lower part is hidden by the
 * section's edge. Dark in both modes. As the page scrolls the moon sets behind that edge and the
 * girls stay; with reduced motion nothing moves.
 */
function Hero({ t }: { t: Text }) {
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

function Footer({ t, theme }: { t: Text; theme: Theme }) {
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
