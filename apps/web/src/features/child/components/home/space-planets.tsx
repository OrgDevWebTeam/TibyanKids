import type { RefObject, CSSProperties } from "react";
import {
  type JourneyMap,
  mainLine,
  orbitOf,
  planetPoint,
  tripPath,
} from "@/features/child/utils/journey";
import { PlanetArt } from "@/features/child/components/placement/planet-art";
import { useI18n } from "@/shared/i18n/locale-data";
import { HOME_PLANETS, type HomePlanet, PLANET_COLOR } from "@/features/child/utils/home-world";

/**
 * Every planet grows when the rocket is there: from 124.8px to 149.76 in the frames, and these two
 * to 153.6. With a progress ring it is 142.27px.
 */
const GROWS: ReadonlySet<HomePlanet> = new Set(["arabic", "quran"]);

type FlightLinesProps = {
  map: JourneyMap;
  rtl: boolean;
  trip: Trip | undefined;
  route: RefObject<SVGPathElement | null>;
};

/** The dotted lines between the planets. */
export function FlightLines({ map, rtl, trip, route }: FlightLinesProps) {
  return (
    <svg
      className="cw-journey-lines"
      viewBox={`0 0 ${map.width} ${map.height}`}
      style={{
        strokeWidth: map.stroke,
        strokeDasharray: map.dash.join(" "),
        transform: rtl ? "scaleX(-1)" : undefined,
      }}
      aria-hidden="true"
    >
      {HOME_PLANETS.map((planet, index) => {
        const orbit = orbitOf(map, index);
        return <ellipse key={planet} cx={orbit.cx} cy={orbit.cy} rx={orbit.rx} ry={orbit.ry} />;
      })}
      <path d={mainLine(map)} />
      {trip && (
        <path ref={route} className="cw-journey-route" d={tripPath(map, trip.from, trip.to)} />
      )}
    </svg>
  );
}

type PlanetStopsProps = {
  map: JourneyMap;
  trip: Trip | undefined;
  orbiting: boolean;
  home: HomePlanet;
  progress: Partial<Record<HomePlanet, number>>;
  rtl: boolean;
  across: (x: number) => number;
  planetScale: string;
  words: {
    manners: string[];
    story: undefined;
    faith: string[];
    quran: string[];
    arabic: string[];
  };
  progressId: string;
  choose: (planet: HomePlanet) => void;
};

/** The planets, each with its ring. */
export function PlanetStops({
  map,
  trip,
  orbiting,
  home,
  progress,
  rtl,
  across,
  planetScale,
  words,
  progressId,
  choose,
}: PlanetStopsProps) {
  const { dict } = useI18n();
  const t = dict.spaceHome;
  return (
    <ul aria-label={t.planetsLabel} className="contents">
      {HOME_PLANETS.map((planet, index) => {
        const point = planetPoint(map, index);
        const here = trip ? orbiting && index === trip.to : home === planet;
        const grows = GROWS.has(planet);
        const ring = grows ? 192 : 187.2;
        const percent = here ? undefined : progress[planet];
        return (
          <li
            key={planet}
            data-planet={planet}
            data-here={here || undefined}
            data-grows={grows || undefined}
            data-progress={percent}
            data-rtl={rtl || undefined}
            className="cw-journey-planet"
            style={
              {
                left: across(point.x),
                top: point.y,
                scale: planetScale,
                "--color": PLANET_COLOR[planet],
                "--planet-scale": planetScale,
              } as CSSProperties
            }
          >
            {here && (
              <>
                <span aria-hidden="true" className="cw-journey-glow" />
                <svg
                  aria-hidden="true"
                  className="cw-journey-ring"
                  width={ring}
                  height={ring}
                  viewBox="0 0 156 156"
                >
                  <circle cx={78} cy={78} r={75.75} />
                </svg>
              </>
            )}
            {percent !== undefined && <ProgressRing percent={percent} />}
            <span aria-hidden="true" className="cw-journey-art">
              <PlanetArt
                planet={planet === "story" ? "future" : planet}
                rtl={rtl}
                glow={PLANET_COLOR[planet]}
                words={words[planet]}
                onMap={here ? "here" : percent === undefined ? "rest" : "ring"}
              />
            </span>
            <span aria-hidden="true" className="cw-journey-tag">
              <span className="cw-journey-dot" />
              {t.planets[planet]}
            </span>
            {percent !== undefined && (
              <span id={`${progressId}-${planet}`} hidden>
                {t.planetProgress.replace("{percent}", `${percent}%`)}
              </span>
            )}
            <button
              type="button"
              className="cw-journey-hit"
              aria-label={t.planets[planet]}
              aria-describedby={percent === undefined ? undefined : `${progressId}-${planet}`}
              aria-current={home === planet ? "location" : undefined}
              aria-disabled={trip ? true : undefined}
              onClick={() => choose(planet)}
            />
          </li>
        );
      })}
    </ul>
  );
}

export type Trip = { from: number; to: number };

/** How far a planet is: an arc with its percentage, or the full ring when completed. */
export function ProgressRing({ percent }: { percent: number }) {
  // 142.27px in the frames, at 80% of these units.
  const size = 177.84;
  const stroke = 5.125;
  const label = `${percent}%`;
  const circle = { cx: size / 2, cy: size / 2, r: (size - stroke) / 2, strokeWidth: stroke };
  return (
    <>
      <svg
        aria-hidden="true"
        className="cw-journey-progress"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
      >
        {percent < 100 && <circle {...circle} className="cw-journey-progress-track" />}
        <circle
          {...circle}
          pathLength={100}
          strokeDasharray={percent < 100 ? `${percent} 100` : undefined}
        />
      </svg>
      {percent < 100 && (
        <span
          aria-hidden="true"
          dir="ltr"
          className="cw-journey-percent"
          style={{ top: -size / 2 }}
        >
          {label}
        </span>
      )}
    </>
  );
}
