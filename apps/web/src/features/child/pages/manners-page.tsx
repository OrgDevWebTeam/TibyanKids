import { useRef } from "react";
import { type LoaderFunctionArgs, redirect, useLoaderData } from "react-router";
import planet6Url from "@/assets/child/planet6.webp";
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
  CHARACTER_STORAGE_NAME,
  askedInOrder,
  faithPlace,
  hasSomething,
  keepFaithPlace,
} from "@/features/child/utils/faith-lesson";
import { PET_SHIP_ART, type Pet, chosenPet } from "@/features/child/utils/pet-choice";
import "@/shared/styles/child-world.css";
import {
  type Closed,
  type PlanetTime as TimeToday,
  closedBy,
  getPlanetTime,
} from "@/features/child/api/planet-time-api";
import { RotatePrompt } from "@/features/child/components/lesson/rotate-prompt";
import { SpaceBackground } from "@/shared/components/space-background";
import { HouseGlyph } from "@/features/child/components/lesson/story-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiError } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import {
  ChildLessonBubble,
  ChildLessonStatus,
} from "@/features/child/components/child-lesson-bubble";
import { useChildLesson } from "@/features/child/hooks/use-child-lesson";
import { LeaveDialog } from "@/features/child/components/lesson/manners-planet";
import { PlanetLesson } from "@/features/child/components/lesson/planet-lesson";
import { PlanetTime, TimeUp } from "@/features/child/components/lesson/planet-time";
import "@/features/child/styles/manners-planet.css";

// The Manners planet (Figma "Child World · 6–8", section "13· Manners planet"), named the
// Character planet after the CRS: the questions of the child's next Character lesson, in the
// cockpit, in coral. The Content admin writes the lessons; until there is one, the cockpit's
// window stays empty, as the design's "Default · no content yet".

type MannersData =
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

/** Reads the lesson of the Manners planet. */
export async function loader({ params }: LoaderFunctionArgs): Promise<MannersData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);
  const time = await getPlanetTime(session.token, child.id, "character");
  const closed = time && closedBy(time);
  if (closed) {
    return { timeUp: closed, childId: child.id, pet: chosenPet(child.id) ?? "cat" };
  }

  const [lesson, details] = await Promise.all([
    getFaithLesson(session.token, child.id, "character"),
    getChildDetails(session.token, child.id),
  ]);
  if (!lesson.ok) return { error: lesson.error };
  return {
    childId: child.id,
    childName: child.displayName,
    girl: details.ok && details.data.gender === "female",
    pet: chosenPet(child.id) ?? "cat",
    lesson: lesson.data,
    time,
  };
}

/** The Manners planet, or that its time is over. */
export function Component() {
  const data = useLoaderData<MannersData>();
  const { dict } = useI18n();
  const m = dict.story.manners;

  if ("timeUp" in data) {
    return (
      <div className="child-world" data-theme="dark">
        <PageTitle title={m.planet} />
        <TimeUp childId={data.childId} pet={data.pet} planet="character" closed={data.timeUp} />
      </div>
    );
  }
  if ("error" in data) {
    return (
      <div className="child-world" data-theme="dark">
        <SpaceBackground />
        <PageTitle title={m.planet} />
        <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 px-4 py-8">
          <LoadFailed />
        </main>
      </div>
    );
  }

  return (
    <div className="child-world" data-theme="dark">
      <PageTitle title={m.planet} />
      {hasSomething(data.lesson) ? (
        <PlanetTime childId={data.childId} pet={data.pet} planet="character" first={data.time}>
          <MannersLesson {...data} lesson={data.lesson} />
        </PlanetTime>
      ) : (
        <NoLessonYet {...data} />
      )}
      <RotatePrompt />
    </div>
  );
}

type ChildProps = { childId: string; childName: string; girl: boolean; pet: Pet };

/** One lesson of the Manners planet. */
function MannersLesson({ lesson, ...child }: ChildProps & { lesson: FaithLesson }) {
  const { dict, locale } = useI18n();
  const m = dict.story.manners;
  // The design's plate names the value the lesson teaches ("Manners planet · Kindness").
  const plate = m.plate.replace("{title}", (lesson.value ?? lesson.title)[locale]);
  const questions = askedInOrder(lesson);

  return (
    <PlanetLesson
      {...child}
      planet="manners"
      lesson={{
        steps: questions.map((question) => ({ kind: "question", question })),
        ...faithPlace(child.childId, lesson, CHARACTER_STORAGE_NAME),
      }}
      art={planet6Url}
      plate={() => plate}
      lessonId={lesson.id}
      video={
        lesson.video
          ? {
              contentId: lesson.id,
              stops: questions.map((question) => question.at),
              plate,
              finish: (token) => completeLesson(token, child.childId, lesson.id, "character"),
            }
          : undefined
      }
      words={{
        letsStart: m.letsStart,
        leaveTitle: child.girl ? m.leaveTitleGirl : m.leaveTitle,
      }}
      send={(step, choice, token, attemptId) => {
        // Every step of a Character lesson is a question.
        const code = step.kind === "question" ? step.question.code : "";
        return answerFaith(token, child.childId, code, choice ?? "", attemptId, "character");
      }}
      keep={(place) => keepFaithPlace(child.childId, lesson, place, CHARACTER_STORAGE_NAME)}
    />
  );
}

/** "2 · Default · no content yet": the cockpit with an empty window, Home and the pet. */
function NoLessonYet({ childName, girl, pet }: ChildProps) {
  const { dict } = useI18n();
  const m = dict.story.manners;
  const leave = useRef<HTMLDialogElement>(null);
  const reminder = useChildLesson();

  return (
    <main className="mp-cockpit">
      <span aria-hidden="true" className="mp-side mp-side-start" />
      <span aria-hidden="true" className="mp-side mp-side-end" />
      <div className="mp-window">
        <SpaceBackground />
        <h1 className="sr-only">{m.emptyTitle}</h1>
      </div>
      <p className="mp-plate">
        <img src={planet6Url} alt="" width={36} height={36} />
        <bdi>{m.planet}</bdi>
      </p>
      <div className="mp-console">
        <button type="button" className="mp-home" onClick={() => leave.current?.showModal()}>
          <HouseGlyph className="mp-home-glyph" />
          {m.home}
        </button>
      </div>
      <img className="mp-pet" src={PET_SHIP_ART[pet].quiet} alt="" width={256} height={256} />
      {reminder?.speaking && (
        <ChildLessonBubble reminder={reminder} className="cw-lesson-cockpit" />
      )}
      <ChildLessonStatus reminder={reminder} />
      <LeaveDialog
        dialogRef={leave}
        pet={pet}
        childName={childName}
        title={girl ? m.leaveTitleGirl : m.leaveTitle}
        words={girl ? dict.arabicPlanet.girl : undefined}
      />
    </main>
  );
}
