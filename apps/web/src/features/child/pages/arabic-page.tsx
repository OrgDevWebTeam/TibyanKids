import { EmptyState, buttonClasses } from "@tibyan/ui";
import { useState } from "react";
import {
  Link,
  type LoaderFunctionArgs,
  redirect,
  useLoaderData,
  useRevalidator,
} from "react-router";
import yellowUrl from "@/assets/child/planet-yellow.webp";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import {
  answerArabic,
  completeLetter,
  getArabicProgress,
  getArabicToday,
  listMeanings,
} from "@/features/child/api/arabic-api";
import {
  type ArabicLesson,
  buildLesson,
  isLevelDone,
  keepLesson,
  lessonItems,
  savedLesson,
  stepLetter,
} from "@/features/child/utils/arabic-lesson";
import { type Gender, getChildDetails } from "@/shared/api/children-api";
import { PET_SHIP_ART, type Pet, chosenPet } from "@/features/child/utils/pet-choice";
import { voiceVersion } from "@/features/child/utils/pet-voice";
import { getNameClip } from "@/shared/api/quran-api";
import "@/shared/styles/child-world.css";
import {
  type Closed,
  type PlanetTime as TimeToday,
  closedBy,
  getPlanetTime,
} from "@/features/child/api/planet-time-api";
import { RotatePrompt } from "@/features/child/components/lesson/rotate-prompt";
import { SpaceBackground } from "@/shared/components/space-background";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiError } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { PlanetLesson } from "@/features/child/components/lesson/planet-lesson";
import { PlanetTime, TimeUp } from "@/features/child/components/lesson/planet-time";
import "@/features/child/styles/arabic-planet.css";

// FE-07: the Arabic planet (Figma "Child World · 6–8", section "7· Arabic planet"), in the cockpit of
// the Manners planet. At the letters level (the child's Arabic level 0-1) the next three
// letters: the pet shows each one and plays its name and sound, asks which letter a sound is, and
// the child traces it; then "Word meaning". At the words level (2-3) the next five words: each one
// spelled by its letters' names and said by the pet, read aloud by the child (the AI word check,
// three tries), then its meaning. At the sentences level (4-5) the next five sentences: the child
// taps the word that fills the gap, the pet reads the sentence, and the child reads it (the AI
// sentence check, three tries). The pet speaks (pet-voice.ts, as on the Quran planet), and each
// step's sound plays once it has. A lesson under way is kept on this device ("Welcome back"). There
// is no daily limit but the plan's minutes: "Next lesson" opens the next ones, up to the level's end.

type ArabicData =
  | {
      childId: string;
      childName: string;
      girl: boolean;
      gender?: Gender;
      pet: Pet;
      /** The pet's welcome with the child's name, in the page's language; null without one. */
      nameClip: Blob | null;
      lesson: ArabicLesson;
      /** Every item of the child's level is finished. */
      done: boolean;
      /** Today's time on the planet, for its clock. */
      time: TimeToday | undefined;
    }
  | { error: ApiError }
  /** Today's minutes on this planet are used up. */
  | { timeUp: Closed; childId: string; pet: Pet };

/** Reads the child's Arabic lesson. */
export async function loader({ params }: LoaderFunctionArgs): Promise<ArabicData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);
  const time = await getPlanetTime(session.token, child.id, "arabic");
  const closed = time && closedBy(time);
  if (closed) {
    return { timeUp: closed, childId: child.id, pet: chosenPet(child.id) ?? "cat" };
  }

  const [today, meanings, progress, details, nameClip] = await Promise.all([
    getArabicToday(session.token, child.id),
    listMeanings(session.token, child.id),
    getArabicProgress(session.token, child.id),
    getChildDetails(session.token, child.id),
    getNameClip(session.token, child.id, params.locale === "ar" ? "ar" : "en"),
  ]);
  if (!today.ok) return { error: today.error };
  if (!meanings.ok) return { error: meanings.error };
  if (!progress.ok) return { error: progress.error };
  // Not placed yet: the placement test gives the level first.
  if (today.data.level === null) return redirect(`/${params.locale}/placement`);
  const gender = details.ok ? details.data.gender : undefined;
  return {
    childId: child.id,
    childName: child.displayName,
    girl: gender === "female",
    ...(gender ? { gender } : {}),
    pet: chosenPet(child.id) ?? "cat",
    nameClip,
    lesson: buildLesson(today.data, meanings.data, progress.data, savedLesson(child.id)),
    done: isLevelDone(today.data, progress.data),
    time,
  };
}

/** The Arabic planet, or that its time is over. */
export function Component() {
  const data = useLoaderData<ArabicData>();
  const { dict, locale } = useI18n();
  const t = dict.arabicPlanet;

  if ("timeUp" in data) {
    return (
      <div className="child-world" data-theme="dark">
        <PageTitle title={t.title} />
        <TimeUp childId={data.childId} pet={data.pet} planet="arabic" closed={data.timeUp} />
      </div>
    );
  }
  if (!("error" in data) && data.done) {
    return (
      <div className="child-world" data-theme="dark">
        <SpaceBackground />
        <PageTitle title={t.title} />
        <LevelDone {...data} />
      </div>
    );
  }
  if (!("error" in data) && data.lesson.steps.length > 0) {
    return (
      <div className="child-world" data-theme="dark">
        <PageTitle title={t.title} />
        <PlanetTime childId={data.childId} pet={data.pet} planet="arabic" first={data.time}>
          <ArabicLessons {...data} />
        </PlanetTime>
        <RotatePrompt />
      </div>
    );
  }

  let body = <EmptyState title={t.emptyTitle} description={t.emptyBody} />;
  if ("error" in data) {
    body =
      data.error.kind === "forbidden" ? (
        <EmptyState title={dict.today.noConsentTitle} description={dict.today.noConsentBody} />
      ) : (
        <LoadFailed />
      );
  }
  return (
    <div className="child-world" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={t.title} />
      <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 px-4 py-8">
        {body}
        <Link to={`/${locale}/today`} className={`${buttonClasses("ghost")} self-center`}>
          {dict.story.backToSpace}
        </Link>
      </main>
    </div>
  );
}

type PlanetProps = Extract<ArabicData, { lesson: ArabicLesson }>;

/** Each lesson, then the next one when the child asks for it. */
function ArabicLessons(props: PlanetProps) {
  const revalidator = useRevalidator();
  const [round, setRound] = useState(0);
  return (
    <ArabicPlanet
      key={round}
      {...props}
      onNext={() => void revalidator.revalidate().then(() => setRound(round + 1))}
    />
  );
}

/** The level's Arabic is all finished: the pet says well done. */
function LevelDone({ childName, girl, pet }: Pick<PlanetProps, "childName" | "girl" | "pet">) {
  const { dict, locale } = useI18n();
  const t = dict.arabicPlanet;
  const words = girl ? { ...t, ...t.girl } : t;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-center justify-center gap-6 px-4 py-8 text-center">
      <img src={PET_SHIP_ART[pet].waving} alt="" width={160} height={160} />
      <h1 className="text-3xl font-bold">{words.doneTitle.replace("{name}", childName)}</h1>
      <p className="text-lg">{words.doneBody}</p>
      <Link to={`/${locale}/today`} className={buttonClasses("fun")}>
        {dict.story.backToSpace}
      </Link>
    </main>
  );
}

/** The steps of one Arabic lesson. */
function ArabicPlanet({
  lesson,
  gender,
  nameClip,
  onNext,
  ...child
}: PlanetProps & { onNext: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.arabicPlanet;
  const { childId, girl } = child;
  const meaning = lesson.steps.find((item) => item.kind === "meaning");

  return (
    <PlanetLesson
      {...child}
      planet="arabic"
      lesson={lesson}
      art={yellowUrl}
      plate={(step) => {
        if (step.kind === "meaning") return t.plateMeaning;
        if (step.kind === "word") return t.plateWord;
        if (step.kind === "sentence") return t.plateSentence;
        return t.plateLetter.replace("{letter}", stepLetter(step, lesson.letters)?.letter ?? "");
      }}
      words={{
        letsStart: t.letsStart,
        leaveTitle: girl ? t.girl.leaveTitle : t.leaveTitle,
      }}
      send={(step, choice, token, attemptId) => {
        switch (step.kind) {
          case "trace":
            return completeLetter(token, childId, step.letter.code, attemptId);
          case "question":
            return answerArabic(
              token,
              childId,
              "questions",
              step.question.code,
              choice ?? "",
              attemptId,
            );
          case "meaning":
            return answerArabic(
              token,
              childId,
              "meanings",
              step.item.code,
              choice ?? "",
              attemptId,
            );
          default:
            // Meeting a letter saves nothing: the lesson only moves on.
            return Promise.resolve({ ok: true, data: { correct: true, xp: 0 } });
        }
      }}
      keep={(place) =>
        keepLesson(
          childId,
          place && {
            items: lessonItems(lesson),
            // The letters level's one word meaning; at the words level each word has its own
            ...(meaning && lesson.words.length === 0 ? { meaning: meaning.item.code } : {}),
            ...place,
          },
        )
      }
      voice={{ version: voiceVersion(locale, gender), nameClip }}
      onNext={onNext}
    />
  );
}
