import { type CSSProperties } from "react";
import arabicSmallUrl from "@/assets/landing/planets/arabic-sm.webp";
import arabicUrl from "@/assets/landing/planets/arabic.webp";
import faithSmallUrl from "@/assets/landing/planets/faith-sm.webp";
import faithUrl from "@/assets/landing/planets/faith.webp";
import mannersSmallUrl from "@/assets/landing/planets/manners-sm.webp";
import mannersUrl from "@/assets/landing/planets/manners.webp";
import quranSmallUrl from "@/assets/landing/planets/quran-sm.webp";
import quranUrl from "@/assets/landing/planets/quran.webp";
import storySmallUrl from "@/assets/landing/planets/story-sm.webp";
import storyUrl from "@/assets/landing/planets/story.webp";
import { fill } from "@/shared/utils/auth-rules";
import { Glint, NextIcon, PrevIcon } from "./landing-art";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { SectionHead } from "./section-head";
import { Ticks } from "./ticks";
import { useSlider } from "@/features/landing/hooks/use-slider";

// The five planets in the slider's order, each with its colour from the design system's ramps.
const PLANETS = [
  { id: "quran", colour: "var(--lp-violet-400)", image: quranUrl, small: quranSmallUrl },
  { id: "arabic", colour: "var(--lp-yellow-500)", image: arabicUrl, small: arabicSmallUrl },
  { id: "manners", colour: "var(--lp-coral-500)", image: mannersUrl, small: mannersSmallUrl },
  { id: "faith", colour: "var(--lp-pink-500)", image: faithUrl, small: faithSmallUrl },
  { id: "story", colour: "var(--lp-mint-500)", image: storyUrl, small: storySmallUrl },
] as const;

/** Everything your child learns: the five planets, one card each, in a row that moves by itself. */
export function Worlds() {
  const { dict, locale } = useI18n();
  const t = dict.landing.worlds;
  const { characters } = dict.landing;
  const { region, track, active, asked, goTo, onKeyDown } = useSlider(PLANETS.length, locale);
  const place = (text: string, index: number) =>
    fill(text, {
      n: formatNumber(locale, index + 1),
      t: formatNumber(locale, PLANETS.length),
      name: t[PLANETS[index]!.id].name,
    });

  return (
    <section id="lp-worlds" className="lp-sec lp-worlds" aria-labelledby="lp-worlds-title">
      <div className="lp-wrap">
        <SectionHead
          id="lp-worlds-title"
          icon={<Glint />}
          eyebrow={t.eyebrow}
          title={t.title}
          sub={t.sub}
        />
      </div>
      <div
        ref={region}
        className="lp-slider lp-reveal"
        role="region"
        aria-roledescription={t.role}
        aria-label={t.label}
      >
        {/* A scrolling row must be reachable by keyboard (WCAG 2.1.1): it takes focus and the
            arrow keys move it, as in the design. The linter only expects that of widget roles. */}
        {/* eslint-disable jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions */}
        <div
          ref={track}
          className="lp-track"
          role="group"
          tabIndex={0}
          aria-label={t.keys}
          onKeyDown={onKeyDown}
        >
          {PLANETS.map(({ id, colour, image, small }, index) => (
            <article
              key={id}
              className="lp-slide"
              role="group"
              aria-roledescription={t.roleSlide}
              aria-label={place(t.slide, index)}
              data-active={index === active ? "" : undefined}
              style={{ "--c": colour, "--i": index } as CSSProperties}
            >
              <div className="lp-w-card lp-space-panel">
                <div className="lp-w-planet">
                  <img
                    src={image}
                    srcSet={`${small} 320w, ${image} 640w`}
                    sizes="(max-width: 599px) 60vw, 280px"
                    width={640}
                    height={396}
                    alt=""
                    draggable={false}
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <div>
                  <span className="lp-w-kicker">{t.kicker}</span>
                  <h3>{t[id].name}</h3>
                  <p>{fill(t[id].desc, characters)}</p>
                  {id === "story" ? (
                    <ol className="lp-w-steps" aria-label={t.story.steps}>
                      {[t.story.s1, t.story.s2, t.story.s3, t.story.s4].map((step, place) => (
                        <li key={place}>
                          <span aria-hidden="true">{formatNumber(locale, place + 1)}</span>
                          <b>{step}</b>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <Ticks lines={[t[id].b1, t[id].b2, t[id].b3]} />
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
        {/* eslint-enable jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions */}
        <div className="lp-slider-ctrl">
          <button
            type="button"
            className="lp-icon-btn"
            aria-label={t.prev}
            onClick={() => goTo(active - 1)}
          >
            <PrevIcon className="lp-icon lp-flip" />
          </button>
          <div className="lp-dots">
            {PLANETS.map(({ id, colour }, index) => (
              <button
                key={id}
                type="button"
                className="lp-dot"
                style={{ "--c": colour } as CSSProperties}
                aria-label={place(t.goto, index)}
                aria-current={index === active ? "true" : undefined}
                onClick={() => goTo(index)}
              />
            ))}
          </div>
          <button
            type="button"
            className="lp-icon-btn"
            aria-label={t.next}
            onClick={() => goTo(active + 1)}
          >
            <NextIcon className="lp-icon lp-flip" />
          </button>
        </div>
        <p className="lp-slider-count" aria-hidden="true">
          {place(t.status, active)}
        </p>
        <p className="sr-only" aria-live="polite">
          {asked !== undefined && place(t.status, asked)}
        </p>
      </div>
    </section>
  );
}
