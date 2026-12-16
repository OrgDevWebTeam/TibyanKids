import { EmptyState, buttonClasses } from "@tibyan/ui";
import { Link, type LoaderFunctionArgs, redirect, useLoaderData } from "react-router";
import yellowUrl from "@/assets/child/planet-yellow.webp";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import {
  answerArabic,
  completeLetter,
  getArabicProgress,
  listLetters,
  listMeanings,
} from "@/features/arabic/arabic-api";
import {
  type ArabicLesson,
  buildLesson,
  keepLesson,
  savedLesson,
} from "@/features/arabic/arabic-lesson";
import { getChildDetails } from "@/features/children/children-api";
import { type Pet, chosenPet } from "@/features/pet/pet-choice";
import "@/features/story/child-world.css";
import { RotatePrompt } from "@/features/story/rotate-prompt";
import { SpaceBackground } from "@/features/story/space-background";
import { useI18n } from "@/i18n/locale-data";
import { type ApiError } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { PlanetLesson } from "./lesson/planet-lesson";

// FE-07: the Arabic planet (Figma "Child World · 6–8", section "7· Arabic planet"), in the cockpit of
// the Manners planet: a letter's questions, tracing the letter, then "Word meaning". The steps are
// what the API has: the questions and every sound show once it sends them. A lesson under way is
// kept on this device ("Welcome back").

type ArabicData =
  | {
      childId: string;
      childName: string;
      girl: boolean;
      pet: Pet;
      lesson: ArabicLesson;
    }
  | { error: ApiError };

export async function loader({ params }: LoaderFunctionArgs): Promise<ArabicData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);

  const [letters, meanings, progress, details] = await Promise.all([
    listLetters(session.token, child.id),
    listMeanings(session.token, child.id),
    getArabicProgress(session.token, child.id),
    getChildDetails(session.token, child.id),
  ]);
  if (!letters.ok) return { error: letters.error };
  if (!meanings.ok) return { error: meanings.error };
  if (!progress.ok) return { error: progress.error };
  return {
    childId: child.id,
    childName: child.displayName,
    girl: details.ok && details.data.gender === "female",
    pet: chosenPet(child.id) ?? "cat",
    lesson: buildLesson(letters.data, meanings.data, progress.data, savedLesson(child.id)),
  };
}

export function Component() {
  const data = useLoaderData<ArabicData>();
  const { dict, locale } = useI18n();
  const t = dict.arabicPlanet;

  if (!("error" in data) && data.lesson.steps.length > 0) {
    return (
      <div className="child-world" data-theme="dark">
        <PageTitle title={t.title} />
        <ArabicPlanet {...data} />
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

type PlanetProps = Exclude<ArabicData, { error: ApiError }>;

function ArabicPlanet({ lesson, ...child }: PlanetProps) {
  const { dict } = useI18n();
  const t = dict.arabicPlanet;
  const { childId, girl } = child;
  const meaning = lesson.steps.find((item) => item.kind === "meaning");

  return (
    <PlanetLesson
      {...child}
      planet="arabic"
      lesson={lesson}
      art={yellowUrl}
      plate={(step) =>
        step.kind === "meaning"
          ? t.plateMeaning
          : t.plateLetter.replace("{letter}", lesson.letter?.letter ?? "")
      }
      words={{
        letsStart: t.letsStart,
        leaveTitle: girl ? t.girl.leaveTitle : t.leaveTitle,
      }}
      send={(step, choice, token, attemptId) => {
        if (step.kind === "trace")
          return completeLetter(token, childId, step.letter.code, attemptId);
        return step.kind === "question"
          ? answerArabic(token, childId, "questions", step.question.code, choice ?? "", attemptId)
          : answerArabic(token, childId, "meanings", step.item.code, choice ?? "", attemptId);
      }}
      keep={(place) =>
        keepLesson(
          childId,
          place && {
            ...(lesson.letter ? { letter: lesson.letter.code } : {}),
            ...(meaning ? { meaning: meaning.item.code } : {}),
            ...place,
          },
        )
      }
    />
  );
}
