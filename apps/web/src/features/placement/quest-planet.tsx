import { useI18n } from "@/i18n/locale-data";
import { type PlacementTrack } from "./placement-api";
import { PlanetArt } from "./planet-art";
import "./welcome.css";
import "./quest-planet.css";

/**
 * "Planet Group 3 · Quran" and "Planet Group 4 · Arabic" (quest header): the subject's planet with
 * its words, at the end of the assessment's header. Decorative. The sizes are in quest-planet.css.
 */
export function QuestPlanet({ track }: { track: PlacementTrack }) {
  const { dict, locale } = useI18n();
  return (
    <span aria-hidden="true" className={`cw-quest-planet cw-quest-planet-${track}`}>
      <span className="cw-quest-planet-centre">
        <PlanetArt
          planet={track}
          rtl={locale === "ar"}
          words={dict.placement.welcome.words[track]}
        />
      </span>
    </span>
  );
}
