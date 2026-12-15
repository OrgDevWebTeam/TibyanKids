import { buttonClasses } from "@tibyan/ui";
import { type CSSProperties } from "react";
import { redirect, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { ChildLessonBubble } from "./child-lesson-bubble";
import { ChildWorldBar } from "./child-world-bar";
import { useChildLesson } from "./use-child-lesson";
import { BookOpenIcon, PlayIcon, SparklesIcon } from "@/features/dashboard/dashboard-icons";
import { type ChildSummary, loadChildSummary } from "./child-summary";
import { type HomePlanet, PLANET_COLOR, missionPlanet, planetMissions } from "./home/home-world";
import { OrbitHome, type PlanetStop } from "./home/orbit-home";
import { SpaceHome } from "./home/space-home";
import { type Pet, chosenPet } from "@/features/pet/pet-choice";
import { listPlacements } from "@/features/placement/placement-api";
import { tracksToPlace } from "@/features/placement/placement-needed";
import { PROTOTYPE_SURAHS, listAyat } from "@/features/quran/quran-api";
import { openQuran } from "@/features/quran/quran-choice";
import "@/features/story/child-world.css";
import { SpaceBackground } from "@/features/story/space-background";
import { RotatePrompt } from "@/features/story/rotate-prompt";
import { openStory } from "@/features/story/story-choice";
import { type PlanRow, planRows } from "@/features/today/plan-rows";
import { getToday } from "@/features/today/today-api";
import { plural } from "@/i18n/format";
import { type Locale } from "@/i18n/config";
import { useI18n } from "@/i18n/locale-data";
import { type ApiError } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// C01 — the child's home (FE-02, BE-04): Figma "Child World · 6–8", by age: section "5· home space
// 9-11" (the planets on one orbit) for ages 9–11, else "9· Space home 6–8 · Journey map" (section 14,
// ages 12–14, is not built yet), both in pages/home, and section "6 · Mission flow",
// the missions pop-up opened from its missions button. Each item the planner chose for today is one
// mission: an ayah to recite (continue or review) or a lesson. A story opens the lesson journey and
// an ayah the Quran session (FE-01); the other lessons have no screen yet (no design), so their
// missions say "Soon". The pet meals come with their API. A new child first
// takes the placement tests (section 2, "Welcome + placement assessment"), then chooses a pet
// (section 4), then sees the planets. The plan needs the parent's consent (403). Tapping the planet the
// rocket is parked by opens it, as its mission would (the design has no frame for this tap).

type TodayData =
  | {
      rows: PlanRow[];
      date: string;
      childId: string;
      childName: string;
      pet?: Pet;
      summary: ChildSummary;
    }
  | { error: ApiError };

export async function loader({ params }: LoaderFunctionArgs): Promise<TodayData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);

  // The placement tests first, before the API makes today's plan from the child's levels. When the
  // list fails, the day opens as it is: the tests can come next time.
  const placements = await listPlacements(session.token, child.id);
  if (placements.ok && tracksToPlace(child.id, placements.data).length > 0) {
    return redirect(`/${params.locale}/placement`);
  }
  const [plan, ayat, summary] = await Promise.all([
    getToday(session.token, child.id),
    listAyat(session.token),
    loadChildSummary(session.token, child.id),
  ]);
  if (!plan.ok) return { error: plan.error };
  // The space buddy, once on this device (section 4 · Pet).
  const pet = chosenPet(child.id);
  if (!pet) return redirect(`/${params.locale}/pet`);
  return {
    rows: planRows(plan.data, ayat.ok ? ayat.data : []),
    date: plan.data.date,
    childId: child.id,
    childName: child.displayName,
    pet,
    summary,
  };
}

const SHEET =
  "w-full max-w-[480px] rounded-[28px] border border-[rgb(255_255_255/0.16)] bg-[rgb(30_22_69/0.88)] p-6 shadow-[0_24px_48px_rgb(5_3_19/0.5)] backdrop-blur-xl";

export function Component() {
  const data = useLoaderData<TodayData>();
  const { dict, locale } = useI18n();
  const navigate = useNavigate();
  const reminder = useChildLesson();
  const t = dict.today;

  if ("error" in data) {
    return (
      <div className="child-world" data-theme="dark">
        <SpaceBackground />
        <PageTitle title={dict.screens.today} />
        <ChildWorldBar reminder={reminder} />
        <main className="flex flex-col items-center px-4 pt-4 pb-10 sm:pt-10">
          {data.error.kind === "forbidden" ? (
            <section className={`${SHEET} text-center`}>
              <h1 className="text-2xl leading-8 font-bold">{t.noConsentTitle}</h1>
              <p className="mt-2 text-[#a99bdb]">{t.noConsentBody}</p>
            </section>
          ) : (
            <div className="w-full max-w-[480px]">
              <LoadFailed />
            </div>
          )}
        </main>
      </div>
    );
  }

  const go = (path: string) => void navigate(path);
  const home = {
    childId: data.childId,
    childName: data.childName,
    pet: data.pet,
    streak: data.summary.rewards?.streak,
    count: data.rows.length,
    reminder: reminder?.speaking && <ChildLessonBubble reminder={reminder} />,
    missions:
      data.rows.length === 0 ? (
        <p className="leading-6 font-medium text-[#a99bdb]">{t.emptyBody}</p>
      ) : (
        <ul className="flex flex-col gap-3 tablet:gap-4">
          {data.rows.map((row) => (
            <MissionRow key={row.key} row={row} />
          ))}
        </ul>
      ),
  };

  return (
    <div className="child-world fixed inset-0 overflow-hidden" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={dict.screens.today} />
      {data.summary.details?.ageBand === "9-11" ? (
        <OrbitHome {...home} stopFor={(planet) => planetStop(planet, data.rows, locale, t, go)} />
      ) : (
        <SpaceHome
          {...home}
          openPlanet={(planet) => planetStop(planet, data.rows, locale, t, go).start}
        />
      )}
      {/* The bar is drawn over the sky. */}
      <div className="relative z-10">
        <ChildWorldBar reminder={reminder} summary={data.summary} />
      </div>
      <RotatePrompt />
    </div>
  );
}

type TodayDict = ReturnType<typeof useI18n>["dict"]["today"];

/** How a mission reads: its title and the line under it. */
function missionText(row: PlanRow, locale: Locale, t: TodayDict) {
  if (row.kind === "ayah") {
    const surah = row.surahName ? row.surahName[locale] : String(row.surah);
    return {
      title: row.rule === "review_errors" ? t.reviewMission : t.quranMission,
      subtitle: t.ayahLine.replace("{surah}", surah).replace("{ayah}", String(row.ayah)),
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
 * What starts a mission: the Quran session for an ayah of the prototype's surahs (FE-01), the
 * lesson journey for a story. Undefined when the mission has no screen yet.
 */
function missionStart(row: PlanRow, locale: Locale, go: (path: string) => void) {
  if (row.kind === "ayah") {
    if (!(row.surah in PROTOTYPE_SURAHS)) return undefined;
    return quranStart(row.surah, locale, go);
  }
  if (row.type !== "story") return undefined;
  const contentId = row.contentId;
  return () => {
    openStory(contentId);
    go(`/${locale}/lesson`);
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
 * Quran planet always opens (a running session goes on, else the design's surah); the other planets
 * have nothing to open without a mission.
 */
function planetStop(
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
  return {
    ...(missions[0] ? { line: line(missions[0]) } : {}),
    ...(planet === "quran" ? { start: quranStart(DEFAULT_SURAH, locale, go) } : {}),
  };
}

/**
 * A mission (Figma section "6 · Mission flow", CW/Mission card): Glass/Child · Surface, its art in
 * its planet's colour, the title and the line under it, and its button in the same colour with
 * the Fun button's dark label (#1A1238). The design's button is "Done", which marks the mission done and feeds the pet; the API has no done
 * yet, so the button starts the mission, and a mission with no screen yet says "Soon".
 */
function MissionRow({ row }: { row: PlanRow }) {
  const { dict, locale } = useI18n();
  const t = dict.today;
  const navigate = useNavigate();
  const { title, subtitle } = missionText(row, locale, t);
  const start = missionStart(row, locale, (path) => void navigate(path));
  const planet = missionPlanet(row);
  // A mission on no planet takes the violet of the design's habit mission.
  const color = planet ? PLANET_COLOR[planet] : "#8b7cf6";
  let icon = <SparklesIcon className="size-6" />;
  if (row.kind === "ayah") icon = <BookOpenIcon className="size-6" />;
  else if (row.type === "story") icon = <PlayIcon className="size-6" />;

  return (
    <li className="flex min-h-[72px] items-center gap-3 rounded-[20px] border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] p-3">
      <span
        aria-hidden="true"
        className="grid size-12 shrink-0 place-items-center rounded-[14px] text-[#1a0d1f]"
        style={{ background: color }}
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <bdi className="truncate leading-6 font-bold text-[#f3f0ff]">{title}</bdi>
        <span className="line-clamp-2 text-sm leading-5 font-medium text-[#a99bdb]">
          {subtitle}
        </span>
      </span>
      {start ? (
        <button
          type="button"
          onClick={start}
          className={`${buttonClasses("fun")} shrink-0`}
          style={
            {
              "--tibyan-fun": color,
              "--tibyan-fun-edge": `color-mix(in srgb, ${color} 80%, #000)`,
            } as CSSProperties
          }
          aria-label={`${t.start}: ${title}`}
        >
          {t.start}
        </button>
      ) : (
        // No screen for this mission yet.
        <span className="shrink-0 rounded-full border border-dashed border-[rgb(255_255_255/0.3)] px-3 py-1 text-sm font-bold text-[#a99bdb]">
          {t.soon}
        </span>
      )}
    </li>
  );
}
