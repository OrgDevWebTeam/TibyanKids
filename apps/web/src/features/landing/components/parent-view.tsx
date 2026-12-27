import { useState } from "react";
import { ChartIcon, HeartIcon, MicIcon, NoteIcon, VideoIcon } from "./landing-art";
import { useI18n } from "@/shared/i18n/locale-data";
import { SectionHead } from "./section-head";
import { Tabs, tabId } from "./tabs";

// Pictures of the design's own parent dashboard, in each language, dark in both modes.
const PICTURES = import.meta.glob<string>("@/assets/landing/parents/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
/** The address of a picture. */
const picture = (name: string) => PICTURES[`/src/assets/landing/parents/${name}.webp`];

const SCREENS = ["dash", "report", "quran"] as const;
const PANEL = "lp-dash";

/** What parents see: what the dashboard gives them, and three of its screens. */
export function ParentView() {
  const { dict, locale } = useI18n();
  const t = dict.landing.parents;
  const [screen, setScreen] = useState<(typeof SCREENS)[number]>("dash");
  const points = [
    { Icon: ChartIcon, ...t.p1 },
    { Icon: MicIcon, ...t.p2 },
    { Icon: NoteIcon, ...t.p3 },
    { Icon: VideoIcon, ...t.p4 },
    { Icon: HeartIcon, ...t.p5 },
  ];
  const full = picture(`${screen}-${locale}`);
  const medium = picture(`${screen}-${locale}-md`);

  return (
    <section id="lp-parents" className="lp-sec" aria-labelledby="lp-parents-title">
      <div className="lp-wrap">
        <SectionHead
          id="lp-parents-title"
          icon={<ChartIcon />}
          eyebrow={t.eyebrow}
          title={t.title}
          sub={t.sub}
        />
        <div className="lp-parents-grid">
          <ul className="lp-points">
            {points.map(({ Icon, title, text }, index) => (
              <li key={index} className="lp-point lp-reveal">
                <span className="lp-point-icon">
                  <Icon />
                </span>
                <div>
                  <b>{title}</b>
                  <span>{text}</span>
                </div>
              </li>
            ))}
          </ul>
          <div>
            <Tabs
              className="lp-dash-tabs"
              label={t.tabs}
              items={SCREENS.map((id) => ({ id, title: t[id].name }))}
              value={screen}
              onChange={setScreen}
              panel={PANEL}
            />
            <div id={PANEL} role="tabpanel" aria-labelledby={tabId(PANEL, screen)}>
              <figure>
                <div className="lp-frame">
                  <img
                    src={full}
                    srcSet={`${medium} 960w, ${full} 1440w`}
                    sizes="(min-width: 1024px) 680px, 100vw"
                    width={1440}
                    height={900}
                    alt={t[screen].alt}
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <figcaption className="lp-example">
                  <span className="lp-example-badge">{t.example}</span> {t.exampleNote}
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
