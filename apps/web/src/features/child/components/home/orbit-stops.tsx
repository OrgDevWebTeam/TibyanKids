import type { Dispatch, SetStateAction, CSSProperties } from "react";
import rocketUrl from "@/assets/home/rocket.webp";
import { PlanetArt } from "@/features/child/components/placement/planet-art";
import { useI18n } from "@/shared/i18n/locale-data";
import { HOME_PLANETS, type HomePlanet, PLANET_COLOR } from "@/features/child/utils/home-world";

/** The planets' places: 72° apart, clockwise from the front of the orbit (90°). */
const BASE_ANGLE: Record<HomePlanet, number> = {
  arabic: 90,
  manners: 162,
  faith: 234,
  quran: 306,
  story: 18,
};

type OrbitStopsProps = {
  selected: HomePlanet | undefined;
  flight: Flight | undefined;
  home: HomePlanet;
  progress: Partial<Record<HomePlanet, number>>;
  rtl: boolean;
  cardId: string;
  setSelected: Dispatch<SetStateAction<HomePlanet | undefined>>;
  choose: (planet: HomePlanet) => void;
};

/** The planets, each with its ring. */
export function OrbitStops({
  selected,
  flight,
  home,
  progress,
  rtl,
  cardId,
  setSelected,
  choose,
}: OrbitStopsProps) {
  const { dict } = useI18n();
  const t = dict.spaceHome;
  const words = dict.placement.welcome.words;
  return (
    <ul aria-label={t.planetsLabel} className="contents">
      {HOME_PLANETS.map((planet) => {
        const isSelected = selected === planet;
        const isTarget = flight?.to === planet;
        const parked = home === planet && !flight;
        const completed = progress[planet] === 100;
        return (
          <li
            key={planet}
            data-planet={planet}
            data-selected={isSelected || undefined}
            data-target={isTarget || undefined}
            className="cw-orbit-planet"
            style={
              {
                "--base": `${BASE_ANGLE[planet]}deg`,
                "--color": PLANET_COLOR[planet],
              } as CSSProperties
            }
          >
            {completed && !isSelected && !isTarget && (
              <span aria-hidden="true" className="cw-orbit-done" />
            )}
            {(isSelected || isTarget) && (
              <>
                <span aria-hidden="true" className="cw-orbit-glow" />
                <span aria-hidden="true" className="cw-orbit-ring" />
              </>
            )}
            <span aria-hidden="true" className="cw-orbit-art">
              <PlanetArt
                planet={planet === "story" ? "future" : planet}
                rtl={rtl}
                glow={PLANET_COLOR[planet]}
                words={planet === "story" ? undefined : words[planet]}
              />
            </span>
            <span className="cw-orbit-tag">
              <span aria-hidden="true" className="cw-orbit-tag-dot" />
              {t.planets[planet]}
            </span>
            <span aria-hidden="true" className="cw-orbit-rocket-spot" />
            {parked && (
              <span aria-hidden="true" className="cw-orbit-rocket">
                <span className="cw-orbit-rocket-pad" />
                <img src={rocketUrl} alt="" width={96} height={186} />
              </span>
            )}
            {completed && (
              <span id={`${cardId}-${planet}`} hidden>
                {t.planetProgress.replace("{percent}", "100%")}
              </span>
            )}
            <button
              type="button"
              className="cw-orbit-hit"
              aria-label={t.planets[planet]}
              aria-describedby={completed ? `${cardId}-${planet}` : undefined}
              aria-expanded={isSelected}
              aria-controls={isSelected ? cardId : undefined}
              onClick={() => (isSelected ? setSelected(undefined) : choose(planet))}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** `start` and `end`: the rocket's size by each planet, against the one it is drawn at. */
export type Flight = { to: HomePlanet; d: string; color: string; start: number; end: number };
