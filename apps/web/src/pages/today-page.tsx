import { buttonClasses } from "@tibyan/ui";
import { type CSSProperties } from "react";
import { redirect, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { ChildLessonBubble } from "./child-lesson-bubble";
import { ChildWorldBar } from "./child-world-bar";
import { useChildLesson } from "./use-child-lesson";
import { BookOpenIcon, PlayIcon, SparklesIcon } from "@/features/dashboard/dashboard-icons";
import { type HomePlanet, PLANET_COLOR, missionPlanet } from "./home/home-world";
import { SpaceHome } from "./home/space-home";
import { type Pet, chosenPet } from "@/features/pet/pet-choice";
import { type PlacementTrack, listPlacements } from "@/features/placement/placement-api";
import { placeBefore } from "@/features/placement/placement-choice";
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

// C01 — the child's home (FE-02, BE-04): Figma "Child World · 6–8", section "9· Space home ·
// Journey map" (the planets, the rocket and the pet, pages/home) and section "6 · Mission flow",
// the missions pop-up opened from its missions button. Each item the planner chose for today is one
// mission: an ayah to recite (continue or review) or a lesson. A story opens the lesson journey and
// an ayah the Quran session (FE-01); the other lessons have no screen yet (no design), so their
// missions say "Soon". The streak, XP, level and pet meals come with their APIs. A new child first
// chooses a pet (section 4). A subject's placement test (section 2, "Welcome + placement
// assessment") comes the first time the child starts that subject (Mohammad, 11/12): the Quran test
// before the first Quran session. The plan needs the parent's consent (403). Tapping the planet the
// rocket is parked by opens it, as its mission would (the design has no frame for this tap).

type TodayData =
  | {
      rows: PlanRow[];
      date: string;
      childId: string;
      childName: string;
      pet?: Pet;
      /** The tracks whose placement test is not done yet. */
      unplaced: PlacementTrack[];
    }
  | { error: ApiError };

export async function loader({ params }: LoaderFunctionArgs): Promise<TodayData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);

  const [plan, ayat, placements] = await Promise.all([
    getToday(session.token, child.id),
    listAyat(session.token),
    listPlacements(session.token, child.id),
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
    // When the list fails, the subjects open as they are: the test can come next time.
    unplaced: placements.ok
      ? placements.data.filter((track) => track.status !== "completed").map(({ track }) => track)
      : [],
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

  return (
    <div className="child-world fixed inset-0 overflow-hidden" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={dict.screens.today} />
      <SpaceHome
        childId={data.childId}
        childName={data.childName}
        pet={data.pet}
        reminder={reminder?.speaking && <ChildLessonBubble reminder={reminder} />}
        count={data.rows.length}
        openPlanet={(planet) =>
          planetStart(planet, data.rows, locale, data.unplaced, (path) => void navigate(path))
        }
        missions={
          data.rows.length === 0 ? (
            <p className="leading-6 font-medium text-[#a99bdb]">{t.emptyBody}</p>
          ) : (
            <ul className="flex flex-col gap-3 tablet:gap-4">
              {data.rows.map((row) => (
                <MissionRow key={row.key} row={row} unplaced={data.unplaced} />
              ))}
            </ul>
          )
        }
      />
      {/* The bar is drawn over the sky. */}
      <div className="relative z-10">
        <ChildWorldBar reminder={reminder} />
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
function missionStart(
  row: PlanRow,
  locale: Locale,
  unplaced: PlacementTrack[],
  go: (path: string) => void,
) {
  if (row.kind === "ayah") {
    if (!(row.surah in PROTOTYPE_SURAHS)) return undefined;
    return quranStart(row.surah, locale, unplaced, go);
  }
  if (row.type !== "story") return undefined;
  const contentId = row.contentId;
  return () => {
    openStory(contentId);
    go(`/${locale}/lesson`);
  };
}

/** The Quran session of a surah; the first one starts with the Quran placement test. */
function quranStart(
  surah: number,
  locale: Locale,
  unplaced: PlacementTrack[],
  go: (path: string) => void,
) {
  return () => {
    openQuran(surah);
    if (unplaced.includes("quran")) {
      placeBefore("quran", "quran");
      go(`/${locale}/placement`);
    } else {
      go(`/${locale}/quran`);
    }
  };
}

/** The surah the Quran planet opens on without a Quran mission today: the design's Al-Ikhlas. */
const DEFAULT_SURAH = 112;

/**
 * What opens a planet tapped on the map: its first mission of today that has a screen. The Quran
 * planet always opens (a running session goes on, else the design's surah); the other planets
 * have nothing to open without a mission.
 */
function planetStart(
  planet: HomePlanet,
  rows: PlanRow[],
  locale: Locale,
  unplaced: PlacementTrack[],
  go: (path: string) => void,
) {
  for (const row of rows) {
    if (missionPlanet(row) !== planet) continue;
    const start = missionStart(row, locale, unplaced, go);
    if (start) return start;
  }
  return planet === "quran" ? quranStart(DEFAULT_SURAH, locale, unplaced, go) : undefined;
}

/**
 * A mission (Figma section "6 · Mission flow", CW/Mission card): Glass/Child · Surface, its art in
 * its planet's colour, the title and the line under it, and its button in the same colour with
 * the Fun button's dark label (#1A1238). The design's button is "Done", which marks the mission done and feeds the pet; the API has no done
 * yet, so the button starts the mission, and a mission with no screen yet says "Soon".
 */
function MissionRow({ row, unplaced }: { row: PlanRow; unplaced: PlacementTrack[] }) {
  const { dict, locale } = useI18n();
  const t = dict.today;
  const navigate = useNavigate();
  const { title, subtitle } = missionText(row, locale, t);
  const start = missionStart(row, locale, unplaced, (path) => void navigate(path));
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
