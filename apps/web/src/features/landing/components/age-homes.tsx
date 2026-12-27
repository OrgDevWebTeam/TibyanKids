import { type PointerEvent, useEffect, useRef, useState } from "react";
import satelliteUrl from "@/assets/landing/home/satellite.webp";
import { fill } from "@/shared/utils/auth-rules";
import { KidsIcon } from "./landing-art";
import { type Locale } from "@/shared/i18n/config";
import { useI18n } from "@/shared/i18n/locale-data";
import { type Band, ageRange, BANDS, shortRange } from "@/features/landing/utils/ages";
import { SectionHead } from "./section-head";
import { Tabs, tabId } from "./tabs";
import { Ticks } from "./ticks";

// The home space of each age, as pictures of the design's own screens: a computer's (1440 × 1024)
// from 768px, a phone's (844 × 390) below it. The designer's names, dark in both modes.
const PICTURES = import.meta.glob<string>("@/assets/landing/home/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
/** The address of a picture. */
const picture = (name: string) => PICTURES[`/src/assets/landing/home/${name}.webp`];

type View = "desk" | "ph";
const SIZES = { desk: [1440, 1024], ph: [844, 390] } as const;
// 6–8 is in layers, as in the design: the path moves sideways under the bars and the satellite
const LAYERS = {
  desk: { track: [1660, 1024], nav: [1312, 56], bottom: [1312, 122] },
  ph: { track: [968, 390], nav: [748, 44], bottom: [748, 73] },
} as const;

const PANEL = "lp-age";
const PREFIX = { explorer: "h68", navigator: "h911", captain: "h1214" } as const;

/** A home space for each age: one at a time, chosen with the tabs, and what it is like. */
export function AgeHomes() {
  const { dict, locale } = useI18n();
  const t = dict.landing.ages;
  const [chosen, setChosen] = useState<Band["id"]>("explorer");
  const rangeOf = (band: Band) => shortRange(locale, dict.landing, band);

  return (
    <section id="lp-ages" className="lp-sec" aria-labelledby="lp-ages-title">
      <div className="lp-wrap">
        <SectionHead
          id="lp-ages-title"
          icon={<KidsIcon />}
          eyebrow={t.eyebrow}
          title={t.title}
          sub={t.sub}
        />
        <Tabs
          className="lp-age-tabs lp-reveal"
          label={t.tabs}
          items={BANDS.map((band) => ({
            id: band.id,
            title: t[band.id].name,
            sub: rangeOf(band),
          }))}
          value={chosen}
          onChange={setChosen}
          panel={PANEL}
        />
        {/* Every age is in the same place, so the panel is as tall as the tallest one and the page
            does not jump when the age changes. */}
        <div
          id={PANEL}
          className="lp-age-view lp-reveal"
          role="tabpanel"
          aria-labelledby={tabId(PANEL, chosen)}
        >
          <div className="lp-stack">
            {BANDS.map((band) => (
              <figure key={band.id} inert={band.id !== chosen}>
                <div className="lp-device">
                  {(["desk", "ph"] as const).map((view) => (
                    <HomeScreen
                      // Another language's path starts from its own end
                      key={`${view}-${locale}`}
                      band={band.id}
                      view={view}
                      locale={locale}
                      alt={fill(t[band.id].alt, { range: ageRange(locale, dict.landing, band) })}
                      scroll={t.scroll}
                    />
                  ))}
                </div>
                <figcaption className="lp-example">
                  <span className="lp-pill">{t.example}</span>
                  {t.exampleNote}
                </figcaption>
              </figure>
            ))}
          </div>
          <div className="lp-stack">
            {BANDS.map((band) => (
              <div key={band.id} className="lp-band" inert={band.id !== chosen}>
                <span className="lp-band-age">{rangeOf(band)}</span>
                <h3>{t[band.id].name}</h3>
                <p>{t[band.id].text}</p>
                <Ticks lines={[t[band.id].b1, t[band.id].b2, t[band.id].b3]} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

type ScreenProps = { view: View; locale: Locale; alt: string; scroll: string };

/** A picture of the child's home at this age. */
function HomeScreen({ band, view, locale, alt, scroll }: ScreenProps & { band: Band["id"] }) {
  const name = `${PREFIX[band]}-${locale}-${view}`;
  if (band === "explorer")
    return <PathScreen name={name} view={view} locale={locale} alt={alt} scroll={scroll} />;
  const [width, height] = SIZES[view];
  return (
    <div className="lp-home" data-view={view}>
      <img
        src={picture(name)}
        width={width}
        height={height}
        alt={alt}
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}

/** The 6–8 home: its path is wider than the screen and scrolls sideways, by touch, keys or a drag. */
function PathScreen({ name, view, locale, alt, scroll }: ScreenProps & { name: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const drag = useRef<{ x: number; left: number }>(undefined);
  const { track, nav, bottom } = LAYERS[view];

  // It starts at the Arabic planet and the rocket, which are at the far end in Arabic
  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (!moved.current) element.scrollLeft = locale === "ar" ? element.scrollWidth : 0;
    });
    observer.observe(element);
    observer.observe(element.firstElementChild!);
    return () => observer.disconnect();
  }, [locale]);

  const touched = () => {
    moved.current = true;
  };
  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    touched();
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    drag.current = { x: event.clientX, left: event.currentTarget.scrollLeft };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current)
      event.currentTarget.scrollLeft = drag.current.left - (event.clientX - drag.current.x);
  };
  const onEnd = () => {
    drag.current = undefined;
  };

  return (
    <div className="lp-home" data-view={view}>
      {/* A scrolling area must be reachable by keyboard (WCAG 2.1.1); the browser moves it. */}
      {/* eslint-disable jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions */}
      <div
        ref={strip}
        className="lp-path"
        role="region"
        aria-label={scroll}
        tabIndex={0}
        onKeyDown={touched}
        onWheel={touched}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onEnd}
        onPointerCancel={onEnd}
      >
        <img
          src={picture(`${name}-track`)}
          width={track[0]}
          height={track[1]}
          alt={alt}
          draggable={false}
          loading="lazy"
          decoding="async"
        />
      </div>
      {/* eslint-enable jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions */}
      <Layer className="lp-path-nav" src={picture(`${name}-nav`)} size={nav} />
      <Layer className="lp-path-bottom" src={picture(`${name}-bottom`)} size={bottom} />
      <Layer className={`lp-path-satellite lp-${locale}`} src={satelliteUrl} size={[849, 722]} />
    </div>
  );
}

/** One layer of the picture. */
function Layer({
  className,
  src,
  size: [width, height],
}: {
  className: string;
  src: string | undefined;
  size: readonly [number, number];
}) {
  return (
    <img
      className={`lp-path-layer ${className}`}
      src={src}
      width={width}
      height={height}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}
