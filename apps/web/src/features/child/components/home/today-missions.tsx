import { type HomePlanet, planetMissions } from "@/features/child/utils/home-world";
import type { PlanetStop } from "@/features/child/components/home/orbit-home";
import type { FamilyMission } from "@/shared/api/missions-api";
import { openQuran } from "@/features/child/utils/quran-choice";
import { openLesson } from "@/features/child/api/faith-api";
import { openStory, openStoryPlanet } from "@/features/child/utils/story-choice";
import type { PlanRow } from "@/features/child/utils/plan-rows";
import { plural } from "@/shared/i18n/format";
import type { Locale } from "@/shared/i18n/config";
import { type useI18n } from "@/shared/i18n/locale-data";

type TodayDict = ReturnType<typeof useI18n>["dict"]["today"];

/** How a mission reads: its title and the line under it. */
export function missionText(row: PlanRow, locale: Locale, t: TodayDict) {
  if (row.kind === "ayah") {
    const surah = row.surahName ? row.surahName[locale] : String(row.surah);
    return {
      title: row.rule === "review_errors" ? t.reviewMission : t.quranMission,
      subtitle: t.ayahLine.replace("{surah}", surah).replace("{ayah}", String(row.ayah)),
    };
  }
  if (row.kind === "arabic") {
    return {
      title: t.arabicMission,
      subtitle: plural(locale, row.count, t.arabicDay[row.level]),
    };
  }
  return {
    title: row.title,
    subtitle: [
      t.types[row.type ?? "lesson"],
      row.minutes ? plural(locale, row.minutes, t.minutes) : undefined,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

/**
 * What starts a mission: the Quran session for an ayah of the app's surahs (FE-01), the
 * Arabic planet for its day, the lesson journey for a story. Undefined when the mission has no
 * screen yet.
 */
export function missionStart(row: PlanRow, locale: Locale, go: (path: string) => void) {
  if (row.kind === "ayah") return quranStart(row.surah, locale, go);
  if (row.kind === "arabic") return () => go(`/${locale}/arabic`);
  if (row.type !== "story") return undefined;
  const contentId = row.contentId;
  return () => {
    openStory(contentId);
    go(`/${locale}/lesson`);
  };
}

/** What a linked mission opens: its own lesson or story, else its planet. None without a link. */
export function linkStart(
  { link }: FamilyMission,
  rows: PlanRow[],
  locale: Locale,
  t: TodayDict,
  go: (path: string) => void,
) {
  if (!link?.planet) return undefined;
  const { planet, contentId } = link;
  if (planet === "quran") return planetStop("quran", rows, locale, t, go).start;
  if (planet === "arabic") return () => go(`/${locale}/arabic`);
  if (!contentId) return undefined;
  return () => {
    if (planet === "story") openStory(contentId);
    else openLesson(contentId);
    go(`/${locale}/${planet === "story" ? "lesson" : planet === "faith" ? "faith" : "manners"}`);
  };
}

/** The Quran session of a surah. */
function quranStart(surah: number, locale: Locale, go: (path: string) => void) {
  return () => {
    openQuran(surah);
    go(`/${locale}/quran`);
  };
}

/** The surah the Quran planet opens on without a Quran mission today: the design's Al-Ikhlas. */
const DEFAULT_SURAH = 112;

/**
 * What a planet offers: its first mission of today that has a screen, else its first mission. The
 * Quran planet always opens (a running session goes on, else the design's surah), and so do the
 * Arabic, Faith and Manners planets, on the child’s next lesson; the others have nothing to open without a
 * mission.
 */
export function planetStop(
  planet: HomePlanet,
  rows: PlanRow[],
  locale: Locale,
  t: TodayDict,
  go: (path: string) => void,
): PlanetStop {
  const line = (row: PlanRow) => {
    const text = missionText(row, locale, t);
    return row.kind === "ayah" ? text.subtitle : text.title;
  };
  const missions = planetMissions(rows, planet);
  for (const row of missions) {
    const start = missionStart(row, locale, go);
    if (start) return { line: line(row), start };
  }
  // Its own lessons, not the mission's: the card names the planet only.
  if (planet === "arabic" || planet === "faith" || planet === "manners") {
    return { start: () => go(`/${locale}/${planet}`) };
  }
  // No story today: the planet plays the newest one.
  if (planet === "story") {
    return {
      start: () => {
        openStoryPlanet();
        go(`/${locale}/story`);
      },
    };
  }
  return {
    ...(missions[0] ? { line: line(missions[0]) } : {}),
    ...(planet === "quran" ? { start: quranStart(DEFAULT_SURAH, locale, go) } : {}),
  };
}
