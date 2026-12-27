import { EmptyState, buttonClasses } from "@tibyan/ui";
import { Link, type LoaderFunctionArgs, redirect, useLoaderData } from "react-router";
import roseUrl from "@/assets/dashboard/planet-rose.webp";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { getChildDetails } from "@/shared/api/children-api";
import {
  type FaithLesson,
  answerFaith,
  completeLesson,
  getFaithLesson,
} from "@/features/child/api/faith-api";
import {
  askedInOrder,
  faithPlace,
  hasSomething,
  keepFaithPlace,
} from "@/features/child/utils/faith-lesson";
import { type Pet, chosenPet } from "@/features/child/utils/pet-choice";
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

// The Faith planet (Figma "Child World · 6–8", section "8· Faith planet"): the questions of the
// child's next lesson, in the same cockpit as the Arabic planet, in pink. The lessons come from the
// Content admin through the API; until there is one, the planet says so.

type FaithData =
  | {
      childId: string;
      childName: string;
      girl: boolean;
      pet: Pet;
      lesson: FaithLesson | null;
      time: TimeToday | undefined;
    }
  | { error: ApiError }
  /** Today's minutes on this planet are used up. */
  | { timeUp: Closed; childId: string; pet: Pet };

/** Reads the lesson of the planet. */
export async function loader({ params }: LoaderFunctionArgs): Promise<FaithData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);
  const time = await getPlanetTime(session.token, child.id, "faith");
  const closed = time && closedBy(time);
  if (closed) {
    return { timeUp: closed, childId: child.id, pet: chosenPet(child.id) ?? "cat" };
  }

  const [lesson, details] = await Promise.all([
    getFaithLesson(session.token, child.id),
    getChildDetails(session.token, child.id),
  ]);
  // A child's own login is refused (403) every route its list does not have, so also this one until
  // the API has Faith lessons: there are none to show.
  const notYet = !lesson.ok && lesson.error.kind === "forbidden" && session.childLogin;
  if (!lesson.ok && !notYet) return { error: lesson.error };
  return {
    childId: child.id,
    childName: child.displayName,
    girl: details.ok && details.data.gender === "female",
    pet: chosenPet(child.id) ?? "cat",
    lesson: lesson.ok ? lesson.data : null,
    time,
  };
}

/** The Faith planet, or that its time is over. */
export function Component() {
  const data = useLoaderData<FaithData>();
  const { dict, locale } = useI18n();
  const t = dict.faithPlanet;

  if ("timeUp" in data) {
    return (
      <div className="child-world" data-theme="dark">
        <PageTitle title={t.title} />
        <TimeUp childId={data.childId} pet={data.pet} planet="faith" closed={data.timeUp} />
      </div>
    );
  }
  if (!("error" in data) && hasSomething(data.lesson)) {
    return (
      <div className="child-world" data-theme="dark">
        <PageTitle title={t.title} />
        <PlanetTime childId={data.childId} pet={data.pet} planet="faith" first={data.time}>
          <FaithPlanet {...data} lesson={data.lesson} />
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

type FaithPlanetProps = {
  childId: string;
  childName: string;
  girl: boolean;
  pet: Pet;
  lesson: FaithLesson;
};

/** One lesson of the Faith planet. */
function FaithPlanet({ lesson, ...child }: FaithPlanetProps) {
  const { dict, locale } = useI18n();
  const t = dict.faithPlanet;
  const questions = askedInOrder(lesson);
  const plate = t.plate.replace("{lesson}", lesson.title[locale]);

  return (
    <PlanetLesson
      {...child}
      planet="faith"
      lesson={{
        steps: questions.map((question) => ({ kind: "question", question })),
        ...faithPlace(child.childId, lesson),
      }}
      art={roseUrl}
      plate={() => plate}
      lessonId={lesson.id}
      video={
        lesson.video
          ? {
              contentId: lesson.id,
              stops: questions.map((question) => question.at),
              plate,
              finish: (token) => completeLesson(token, child.childId, lesson.id, "faith"),
            }
          : undefined
      }
      words={{
        letsStart: t.letsStart,
        leaveTitle: child.girl ? t.leaveTitleGirl : t.leaveTitle,
      }}
      send={(step, choice, token, attemptId) => {
        // Every step of a Faith lesson is a question.
        const code = step.kind === "question" ? step.question.code : "";
        return answerFaith(token, child.childId, code, choice ?? "", attemptId);
      }}
      keep={(place) => keepFaithPlace(child.childId, lesson, place)}
    />
  );
}
