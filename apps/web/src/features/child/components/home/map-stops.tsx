import type { Dispatch, SetStateAction, CSSProperties } from "react";
import { PlanetArt } from "@/features/child/components/placement/planet-art";
import { useI18n } from "@/shared/i18n/locale-data";
import { HOME_PLANETS, type HomePlanet, PLANET_COLOR } from "@/features/child/utils/home-world";
import { RING_UNITS, type Spot } from "@/features/child/utils/planet-map";
import { ProgressRing } from "./space-planets";

/** Arabic and Quran grow when chosen, as on the journey map. */
const GROWS: ReadonlySet<HomePlanet> = new Set(["arabic", "quran"]);

type MapStopsProps = {
  spotOf: (planet: HomePlanet) => Spot;
  selected: HomePlanet | undefined;
  flyingTo: HomePlanet | undefined;
  progress: Partial<Record<HomePlanet, number>>;
  rtl: boolean;
  words: {
    manners: string[];
    story: undefined;
    faith: string[];
    quran: string[];
    arabic: string[];
  };
  progressId: string;
  cardId: string;
  setSelected: Dispatch<SetStateAction<HomePlanet | undefined>>;
  choose: (planet: HomePlanet) => void;
};

/** The planets on the map, each with its ring. */
export function MapStops({
  spotOf,
  selected,
  flyingTo,
  progress,
  rtl,
  words,
  progressId,
  cardId,
  setSelected,
  choose,
}: MapStopsProps) {
  const { dict } = useI18n();
  const t = dict.spaceHome;
  return (
    <ul aria-label={t.planetsLabel} className="contents">
      {HOME_PLANETS.map((planet) => {
        const spot = spotOf(planet);
        // The planet the rocket flies to lights up already, as on the orbit.
        const here = selected === planet || flyingTo === planet;
        const percent = here ? undefined : progress[planet];
        const scale = String(spot.ring / RING_UNITS);
        return (
          <li
            key={planet}
            data-planet={planet}
            data-here={here || undefined}
            data-grows={GROWS.has(planet) || undefined}
            data-progress={percent}
            data-rtl={rtl || undefined}
            className="cw-journey-planet"
            style={
              {
                left: spot.x,
                top: spot.y,
                scale,
                "--color": PLANET_COLOR[planet],
                "--planet-scale": scale,
              } as CSSProperties
            }
          >
            {here && (
              <>
                <span aria-hidden="true" className="cw-journey-glow" />
                <svg
                  aria-hidden="true"
                  className="cw-journey-ring"
                  width={GROWS.has(planet) ? 192 : 187.2}
                  height={GROWS.has(planet) ? 192 : 187.2}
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
              aria-expanded={selected === planet}
              aria-controls={selected === planet ? cardId : undefined}
              onClick={() => (selected === planet ? setSelected(undefined) : choose(planet))}
            />
          </li>
        );
      })}
    </ul>
  );
}
