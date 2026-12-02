import { buttonClasses } from "@tibyan/ui";
import { useId } from "react";
import { redirect, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { ChildWorldBar } from "./child-world-bar";
import { BookOpenIcon, PlayIcon, SparklesIcon } from "@/features/dashboard/dashboard-icons";
import { listPlacements } from "@/features/placement/placement-api";
import { listAyat } from "@/features/quran/quran-api";
import "@/features/story/child-world.css";
import { SpaceBackground } from "@/features/story/space-background";
import { openStory } from "@/features/story/story-choice";
import { type PlanRow, planRows } from "@/features/today/plan-rows";
import { getToday } from "@/features/today/today-api";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiError } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// C01 — the child's day (FE-02, BE-04): Figma "Child World · 6–8", section 12, "Missions · Today's
// missions (side sheet)". Each item the planner chose for today is one mission: an ayah to recite
// (continue or review) or a lesson. A story opens the lesson journey; the Quran session (FE-01)
// and the other lessons have no screen yet (no design), so their missions say "Soon". The Space home around it (planets, pet, streak, XP, level)
// comes with its APIs. A child who has not taken the placement test yet takes it first
// (section 2, "Welcome + placement assessment"). The plan needs the parent's consent (403).

type TodayData = { rows: PlanRow[]; date: string } | { error: ApiError };

export async function loader({ params }: LoaderFunctionArgs): Promise<TodayData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/profiles`);

  const [plan, ayat, placements] = await Promise.all([
    getToday(session.token, child.id),
    listAyat(session.token),
    listPlacements(session.token, child.id),
  ]);
  if (!plan.ok) return { error: plan.error };
  // The placement test comes first, once per track.
  if (placements.ok && placements.data.some((track) => track.status !== "completed")) {
    return redirect(`/${params.locale}/placement`);
  }
  return { rows: planRows(plan.data, ayat.ok ? ayat.data : []), date: plan.data.date };
}

const SHEET =
  "w-full max-w-[480px] rounded-[28px] border border-[rgb(255_255_255/0.16)] bg-[rgb(30_22_69/0.88)] p-6 shadow-[0_24px_48px_rgb(5_3_19/0.5)] backdrop-blur-xl";

export function Component() {
  const data = useLoaderData<TodayData>();
  const { dict } = useI18n();
  const t = dict.today;
  const headingId = useId();

  return (
    <div className="child-world" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={dict.screens.today} />
      <ChildWorldBar />
      <main className="flex flex-col items-center px-4 pt-4 pb-10 sm:pt-10">
        {"error" in data ? (
          data.error.kind === "forbidden" ? (
            <section className={`${SHEET} text-center`}>
              <h1 className="text-2xl leading-8 font-bold">{t.noConsentTitle}</h1>
              <p className="mt-2 text-[#a99bdb]">{t.noConsentBody}</p>
            </section>
          ) : (
            <div className="w-full max-w-[480px]">
              <LoadFailed />
            </div>
          )
        ) : (
          <section aria-labelledby={headingId} className={SHEET}>
            <h1 id={headingId} className="text-[32px] leading-10 font-bold text-[#f3f0ff]">
              {t.missionsTitle}
            </h1>
            {data.rows.length === 0 ? (
              <>
                <p className="mt-1 text-[#a99bdb]">{t.emptyTitle}</p>
                <p className="text-[#a99bdb]">{t.emptyBody}</p>
              </>
            ) : (
              <>
                <MissionCount count={data.rows.length} />
                <ul className="mt-4 flex flex-col gap-3">
                  {data.rows.map((row) => (
                    <MissionRow key={row.key} row={row} />
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

function MissionCount({ count }: { count: number }) {
  const { dict, locale } = useI18n();
  return (
    <p className="mt-1 leading-6 font-medium text-[#a99bdb]">
      {plural(locale, count, dict.today.missionCount)}
    </p>
  );
}

const ICON_TILE = "grid size-10 shrink-0 place-items-center rounded-xl text-[#120c2b]";

function MissionRow({ row }: { row: PlanRow }) {
  const { dict, locale } = useI18n();
  const t = dict.today;
  const navigate = useNavigate();

  let title: string;
  let subtitle: string;
  let start: (() => void) | undefined;
  let icon = <SparklesIcon className="size-5" />;
  let tile = "bg-[#ffc53d]";

  if (row.kind === "ayah") {
    title = row.rule === "review_errors" ? t.reviewMission : t.quranMission;
    const surah = row.surahName ? row.surahName[locale] : String(row.surah);
    subtitle = t.ayahLine.replace("{surah}", surah).replace("{ayah}", String(row.ayah));
    icon = <BookOpenIcon className="size-5" />;
    tile = "bg-[#3ddc97]";
  } else {
    title = row.title;
    subtitle = [
      t.types[row.type ?? "lesson"],
      row.minutes ? plural(locale, row.minutes, t.minutes) : undefined,
    ]
      .filter(Boolean)
      .join(" · ");
    if (row.type === "story") {
      icon = <PlayIcon className="size-5" />;
      tile = "bg-[#ff7a59]";
      start = () => {
        openStory(row.contentId);
        void navigate(`/${locale}/lesson`);
      };
    }
  }

  return (
    <li className="flex items-center gap-3 rounded-[20px] border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.04)] p-3">
      <span aria-hidden="true" className={`${ICON_TILE} ${tile}`}>
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <bdi className="truncate leading-6 font-bold text-[#f3f0ff]">{title}</bdi>
        <span className="truncate text-sm leading-5 font-medium text-[#a99bdb]">{subtitle}</span>
      </span>
      {start ? (
        <button
          type="button"
          onClick={start}
          className={`${buttonClasses("fun")} shrink-0 px-4`}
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
