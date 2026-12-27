import { buttonClasses } from "@tibyan/ui";
import { type CSSProperties, type ReactNode } from "react";
import { redirect, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { isChildLocked } from "@/shared/components/plan-limit";
import { ChildLessonBubble } from "@/features/child/components/child-lesson-bubble";
import { ChildWorldBar } from "@/features/child/components/child-world-bar";
import { useChildLesson } from "@/features/child/hooks/use-child-lesson";
import {
  BookOpenIcon,
  CheckIcon,
  PlayIcon,
  SparklesIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { type ChildSummary, loadChildSummary } from "@/features/child/utils/child-summary";
import {
  type HomePlanet,
  PLANET_COLOR,
  domainPlanet,
  missionPlanet,
  planetMissions,
} from "@/features/child/utils/home-world";
import { OrbitHome, type PlanetStop } from "@/features/child/components/home/orbit-home";
import { PlanetMapHome } from "@/features/child/components/home/planet-map-home";
import {
  type PlanetLessons,
  type PlanetProgress,
  currentLesson,
  loadPlanetProgress,
} from "@/features/child/utils/planet-progress";
import { SpaceHome } from "@/features/child/components/home/space-home";
import { todaysMissions } from "@/shared/utils/mission-day";
import {
  childMissions,
  countDone,
  isDoneForChild,
  useMissionFlow,
} from "@/features/child/utils/mission-flow";
import {
  type FamilyMission,
  type Meals,
  listMissions,
  missionWords,
} from "@/shared/api/missions-api";
import { syncPet } from "@/features/child/api/pet-api";
import { PET_SHIP_ART, type Pet } from "@/features/child/utils/pet-choice";
import { listPlacements } from "@/shared/api/placement-api";
import { tracksToPlace } from "@/features/child/utils/placement-needed";
import { listAyat } from "@/shared/api/quran-api";
import { openQuran } from "@/features/child/utils/quran-choice";
import { shouldShowLearningDone } from "@/features/child/utils/learning-day";
import "@/shared/styles/child-world.css";
import { SpaceBackground } from "@/shared/components/space-background";
import { RotatePrompt } from "@/features/child/components/lesson/rotate-prompt";
import { openLesson } from "@/features/child/api/faith-api";
import { openStory, openStoryPlanet } from "@/features/child/utils/story-choice";
import { shouldCelebrate } from "@/features/child/utils/streak-day";
import { type PlanRow, planRows } from "@/features/child/utils/plan-rows";
import { getToday } from "@/features/child/api/today-api";
import { plural } from "@/shared/i18n/format";
import { type Locale } from "@/shared/i18n/config";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiError } from "@/shared/api/client";
import { clearActiveChild, getSession } from "@/shared/session/session-store";

// C01 — the child's home (FE-02, BE-04): Figma "Child World · 6–8", by age: section "5· home space
// 9-11" (the planets on one orbit) for ages 9–11, section "14· Space home 12–14 · planet map" for ages
// 12–14, else "9· Space home 6–8 · Journey map", all in pages/home, and section "6 · Mission flow",
// the missions pop-up opened from its missions button. Each item the planner chose for today is one
// mission: an ayah to recite (continue or review) or a lesson. After them come the real-life
// missions given today: one linked to a lesson opens it and is done with it, any other is confirmed
// by the parent. A story opens the lesson journey and
// an ayah the Quran session (FE-01); the other lessons have no screen yet (no design), so their
// missions say "Soon". Each one Done feeds the pet. A new child first
// takes the placement tests (section 2, "Welcome + placement assessment"), then chooses a pet
// (section 4), then sees the planets. The plan needs the parent's consent (403). Tapping the planet the
// rocket is parked by opens it, as its mission would (the design has no frame for this tap).

type TodayData =
  | {
      rows: PlanRow[];
      /** The real-life missions given today; none when the API did not answer. */
      family: FamilyMission[];
      meals?: Meals;
      date: string;
      childId: string;
      childName: string;
      pet?: Pet;
      summary: ChildSummary;
      progress: PlanetProgress;
      lessons: PlanetLessons;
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
  // The plan got smaller while the child was here, and has no place for them now
  if (!placements.ok && isChildLocked(placements.error)) {
    clearActiveChild();
    return redirect(`/${params.locale}/dashboard`);
  }
  if (placements.ok && tracksToPlace(child.id, placements.data).length > 0) {
    return redirect(`/${params.locale}/placement`);
  }
  const [plan, ayat, summary, family, planets] = await Promise.all([
    getToday(session.token, child.id),
    listAyat(session.token),
    loadChildSummary(session.token, child.id),
    listMissions(session.token, child.id),
    loadPlanetProgress(session.token, child.id),
  ]);
  if (!plan.ok) return { error: plan.error };
  // The space buddy, chosen once (section 4 · Pet).
  const pet = syncPet(session.token, child.id, summary.details?.pet);
  if (!pet) return redirect(`/${params.locale}/pet`);
  // Back with all of today's tasks done: the streak celebration, whose button opens this page.
  if (shouldCelebrate(child.id, summary.rewards)) return redirect(`/${params.locale}/streak`);
  const rows = planRows(plan.data, ayat.ok ? ayat.data : []);
  // Back with the whole plan done: "Today's learning complete!", after the streak's page.
  if (summary.rewards && shouldShowLearningDone(child.id, plan.data.date, rows)) {
    return redirect(`/${params.locale}/learning-complete`);
  }
  return {
    rows,
    family: family.ok ? childMissions(todaysMissions(family.data.missions, new Date())) : [],
    ...(family.ok && family.data.meals ? { meals: family.data.meals } : {}),
    date: plan.data.date,
    childId: child.id,
    childName: child.displayName,
    pet,
    summary,
    ...planets,
  };
}

const SHEET =
  "w-full max-w-[480px] rounded-[28px] border border-[rgb(255_255_255/0.16)] bg-[rgb(30_22_69/0.88)] p-6 shadow-[0_24px_48px_rgb(5_3_19/0.5)] backdrop-blur-xl";

export function Component() {
  const data = useLoaderData<TodayData>();
  const { dict } = useI18n();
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

  // Another child, or another day, starts with its own missions.
  return <Day key={`${data.childId}:${data.date}`} data={data} reminder={reminder} />;
}

type DayProps = {
  data: Exclude<TodayData, { error: ApiError }>;
  reminder: ReturnType<typeof useChildLesson>;
};

function Day({ data, reminder }: DayProps) {
  const { dict, locale } = useI18n();
  const navigate = useNavigate();
  const t = dict.today;
  const flow = useMissionFlow(data.childId, data.family, data.meals);
  const count = data.rows.length + flow.missions.length;

  const go = (path: string) => void navigate(path);
  // A task on no planet ("Brush your teeth") is a family task, apart from the planets' own
  const ofFamily = flow.missions.filter((mission) => !domainPlanet(mission.domain));
  const onPlanets = flow.missions.filter((mission) => !ofFamily.includes(mission));
  const familyRow = (mission: FamilyMission) => (
    <FamilyMissionRow
      key={mission.id}
      mission={mission}
      start={linkStart(mission, data.rows, locale, t, go)}
    />
  );
  const home = {
    childId: data.childId,
    childName: data.childName,
    pet: data.pet,
    streak: data.summary.rewards?.streak,
    count,
    done: countDone([...data.rows.map((row) => row.done), ...flow.missions.map(isDoneForChild)]),
    flow,
    reminder: reminder?.speaking && <ChildLessonBubble reminder={reminder} />,
    missions:
      count === 0 ? (
        <p className="leading-6 font-medium text-[#a99bdb]">{t.emptyBody}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-3 empty:hidden tablet:gap-4">
            {data.rows.map((row) => (
              <MissionRow key={row.key} row={row} />
            ))}
            {onPlanets.map(familyRow)}
          </ul>
          {ofFamily.length > 0 && (
            <section aria-labelledby="family-tasks" className="flex flex-col gap-3 tablet:gap-4">
              <h3 id="family-tasks" className="text-lg leading-7 font-bold text-[#f3f0ff]">
                {t.familyTasks}
              </h3>
              <ul className="flex flex-col gap-3 tablet:gap-4">{ofFamily.map(familyRow)}</ul>
            </section>
          )}
          {flow.meals && flow.meals.total > 0 && data.pet && (
            // "Pet feeding note".
            <p className="flex items-center gap-2 rounded-2xl bg-[#7c5cff] px-3 py-2 text-[13px] leading-[18px] font-medium rtl:leading-5 tablet:gap-2.5 tablet:rounded-[18px] tablet:px-3.5 tablet:py-2.5 tablet:text-base tablet:leading-6 tablet:rtl:leading-7">
              <img src={PET_SHIP_ART[data.pet].quiet} alt="" className="size-8 tablet:size-10" />
              {t.feedsPet}
            </p>
          )}
        </>
      ),
  };

  return (
    <div className="child-world fixed inset-0 overflow-hidden" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={dict.screens.today} />
      {data.summary.details?.ageBand === "9-11" ? (
        <OrbitHome
          {...home}
          progress={data.progress}
          stopFor={(planet) => ({
            ...planetStop(planet, data.rows, locale, t, go),
            lesson: currentLesson(data.lessons[planet]),
          })}
        />
      ) : data.summary.details?.ageBand === "12-14" ? (
        <PlanetMapHome
          {...home}
          progress={data.progress}
          stopFor={(planet) => ({
            ...planetStop(planet, data.rows, locale, t, go),
            lesson: currentLesson(data.lessons[planet]),
          })}
        />
      ) : (
        <SpaceHome
          {...home}
          progress={data.progress}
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
function missionStart(row: PlanRow, locale: Locale, go: (path: string) => void) {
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
function linkStart(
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

type MissionCardProps = {
  title: string;
  subtitle?: string;
  planet?: keyof typeof PLANET_COLOR;
  icon: ReactNode;
  done?: boolean;
  /** The button at the card's end, given the planet's colour; a check mark takes its place. */
  action?: (button: CSSProperties) => ReactNode;
  /** A line under an open mission. */
  note?: string;
};

/**
 * A mission (Figma section "6 · Mission flow", CW/Mission card): Glass/Child · Surface, its art in
 * its planet's colour, the title and the line under it, and its button in the same colour with
 * the Fun button's dark label (#1A1238). Done ("Checked"): the card takes a 12% tint of the colour
 * and the button becomes a 40px check mark.
 */
function MissionCard({ title, subtitle, planet, icon, done, action, note }: MissionCardProps) {
  const { dict } = useI18n();
  // A mission on no planet takes the violet of the design's habit mission.
  const color = planet ? PLANET_COLOR[planet] : "#8b7cf6";
  const button = {
    "--tibyan-fun": color,
    "--tibyan-fun-edge": `color-mix(in srgb, ${color} 80%, #000)`,
  } as CSSProperties;
  return (
    <li
      className="flex flex-col rounded-[20px] border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] p-3 transition-colors duration-300"
      style={
        done
          ? { background: `color-mix(in srgb, ${color} 12%, rgb(255 255 255 / 0.03))` }
          : undefined
      }
    >
      <div className="flex min-h-12 items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-[14px] text-[#1a0d1f]"
          style={{ background: color }}
        >
          {icon}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate leading-6 font-bold text-[#f3f0ff]">
            <bdi>{title}</bdi>
          </span>
          {subtitle && (
            <span className="line-clamp-2 text-sm leading-5 font-medium text-[#a99bdb]">
              <bdi>{subtitle}</bdi>
            </span>
          )}
        </span>
        {done ? (
          <span className="grid size-14 shrink-0 place-items-center">
            <span
              role="img"
              aria-label={dict.today.isDone.replace("{title}", title)}
              className="grid size-10 place-items-center rounded-full text-[#120c2b]"
              style={{ background: color }}
            >
              <CheckIcon className="size-6" />
            </span>
          </span>
        ) : (
          action?.(button)
        )}
      </div>
      {note && !done && (
        <p className="ms-15 mt-2 text-sm leading-5 font-bold" style={{ color }}>
          {note}
        </p>
      )}
    </li>
  );
}

/**
 * A mission of the planner: its button starts it, and it is done when the API says the child
 * finished it. A mission with no screen yet says "Soon".
 */
function MissionRow({ row }: { row: PlanRow }) {
  const { dict, locale } = useI18n();
  const t = dict.today;
  const navigate = useNavigate();
  const { title, subtitle } = missionText(row, locale, t);
  const start = missionStart(row, locale, (path) => void navigate(path));
  let icon = <SparklesIcon className="size-6" />;
  if (row.kind === "ayah" || row.kind === "arabic") icon = <BookOpenIcon className="size-6" />;
  else if (row.type === "story") icon = <PlayIcon className="size-6" />;

  return (
    <MissionCard
      title={title}
      subtitle={subtitle}
      planet={missionPlanet(row)}
      icon={icon}
      done={row.done}
      action={(button) =>
        start ? (
          <button
            type="button"
            onClick={start}
            className={`${buttonClasses("fun")} shrink-0`}
            style={button}
            aria-label={`${t.start}: ${title}`}
          >
            {t.start}
          </button>
        ) : (
          // No screen for this mission yet.
          <span className="shrink-0 rounded-full border border-dashed border-[rgb(255_255_255/0.3)] px-3 py-1 text-sm font-bold text-[#a99bdb]">
            {t.soon}
          </span>
        )
      }
    />
  );
}

/** A real-life mission: its lesson completes it, or the child asks their parent to confirm it. */
function FamilyMissionRow({ mission, start }: { mission: FamilyMission; start?: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.today;
  const { title, task } = missionWords(mission, locale);
  const planet = domainPlanet(mission.domain);
  // Where the child does it; Future skills has no planet of its own here
  const place = planet && planet !== "future" ? dict.spaceHome.planets[planet] : null;
  return (
    <MissionCard
      title={title}
      subtitle={task}
      planet={planet}
      icon={planet ? <SparklesIcon className="size-6" /> : <UsersIcon className="size-6" />}
      done={isDoneForChild(mission)}
      note={mission.link ? undefined : [place, t.askParent].filter(Boolean).join(" · ")}
      action={
        start &&
        ((button) => (
          <button
            type="button"
            onClick={start}
            className={`${buttonClasses("fun")} shrink-0`}
            style={button}
            aria-label={`${t.start}: ${title}`}
          >
            {t.start}
          </button>
        ))
      }
    />
  );
}
