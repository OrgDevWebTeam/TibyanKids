import { useI18n } from "@/shared/i18n/locale-data";
import { type PlacementTrack } from "@/shared/api/placement-api";
import { PlanetArt } from "./planet-art";
import "@/features/child/styles/welcome.css";
import "./quest-planet.css";

/** The subject's planet at the end of the test's header. */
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
