import { redirect, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { chosenPet } from "@/features/child/utils/pet-choice";
import { getChildDetails } from "@/shared/api/children-api";
import {
  getCurrentQuranSession,
  getNameClip,
  getReferenceAudio,
  listAyat,
  recitationLevel,
  startQuranSession,
} from "@/shared/api/quran-api";
import { chosenSurah } from "@/features/child/utils/quran-choice";
import "@/shared/styles/child-world.css";
import { closedBy, getPlanetTime } from "@/features/child/api/planet-time-api";
import { SpaceBackground } from "@/shared/components/space-background";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { Celebration } from "@/features/child/components/lesson/manners-planet";
import { PlanetTime, TimeUp } from "@/features/child/components/lesson/planet-time";
import "@/features/child/styles/quran-planet.css";
import {
  type QuranData,
  PLAN_DONE,
  Session,
} from "@/features/child/components/quran/quran-session";

// The Quran session (FE-01, FE-15, BE-02): the child recites ayah by ayah. session-state.ts has the screens.

/** Reads the child's Quran session. */
export async function loader({ params }: LoaderFunctionArgs): Promise<QuranData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);
  const time = await getPlanetTime(session.token, child.id, "quran");
  const closed = time && closedBy(time);
  if (closed) {
    return { timeUp: closed, childId: child.id, pet: chosenPet(child.id) ?? "cat" };
  }
  const today = `/${params.locale}/today`;

  const surah = chosenSurah();
  let started = surah ? await startQuranSession(session.token, child.id, surah) : undefined;
  // No surah chosen in this tab (a reload), or another one is still running: the running one goes on.
  if (
    !started ||
    (!started.ok && started.error.kind === "conflict" && started.error.code !== PLAN_DONE)
  ) {
    const current = await getCurrentQuranSession(session.token, child.id);
    if (!current.ok) return { error: current.error };
    if (!current.data) return redirect(today);
    started = { ok: true, data: current.data };
  }
  // Every lesson of the plan is done: the teacher decides what comes next
  if (!started.ok && started.error.code === PLAN_DONE) {
    return { planDone: true, childId: child.id, pet: chosenPet(child.id) ?? "cat" };
  }
  if (!started.ok) return { error: started.error };

  // GET /children/:id, not the family's list: a child signed in with a QR may read only their own.
  const [all, details, nameClip] = await Promise.all([
    listAyat(session.token),
    getChildDetails(session.token, child.id),
    getNameClip(session.token, child.id, params.locale === "ar" ? "ar" : "en"),
  ]);
  if (!all.ok) return { error: all.error };
  // The checker's level comes from the child's Quran level: never a guess, so no child, no session.
  if (!details.ok) return { error: details.error };
  const quranLevel = details.data.quranLevel;
  // The session's ayat only: the content admin's plan may be part of the surah
  const { surah: planned, firstAyah = 1, lastAyah = Infinity } = started.data;
  const ayat = all.data.filter(
    ({ surah, ayah }) => surah === planned && ayah >= firstAyah && ayah <= lastAyah,
  );
  // Without its recitation an ayah is still recited: a failed answer only turns Listen off.
  const audio = await Promise.all(
    ayat.map(async ({ surah: number, ayah }) => {
      const found = await getReferenceAudio(session.token, number, ayah);
      return [ayah, found.ok ? found.data : null] as const;
    }),
  );
  return {
    childId: child.id,
    childName: child.displayName,
    ...(details.data.gender ? { gender: details.data.gender } : {}),
    pet: chosenPet(child.id) ?? "cat",
    level: recitationLevel(quranLevel),
    session: started.data,
    ayat,
    audio: Object.fromEntries(audio),
    nameClip,
    time,
  };
}

/** The Quran planet. */
export function Component() {
  const data = useLoaderData<QuranData>();
  const { dict } = useI18n();

  return (
    <div className="child-world" data-theme="dark">
      <PageTitle title={dict.quran.planet} />
      {"timeUp" in data ? (
        <TimeUp childId={data.childId} pet={data.pet} planet="quran" closed={data.timeUp} />
      ) : "planDone" in data ? (
        <Celebration
          childId={data.childId}
          pet={data.pet}
          planet="quran"
          title={dict.quran.planDone}
          summary={dict.quran.planDoneBody}
        />
      ) : "error" in data ? (
        <>
          <SpaceBackground />
          <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 px-4 py-8">
            <LoadFailed />
          </main>
        </>
      ) : (
        <PlanetTime childId={data.childId} pet={data.pet} planet="quran" first={data.time}>
          <Session key={data.session.id} {...data} />
        </PlanetTime>
      )}
    </div>
  );
}
