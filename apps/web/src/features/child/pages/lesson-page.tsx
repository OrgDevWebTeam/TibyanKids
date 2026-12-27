import { AlertBanner, Button, EmptyState, buttonClasses } from "@tibyan/ui";
import { Link, redirect, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { type Pet, chosenPet } from "@/features/child/utils/pet-choice";
import "@/shared/styles/child-world.css";
import { JourneyBar } from "@/features/child/components/lesson/journey-bar";
import {
  DecisionStep,
  EmptyStage,
  LessonComplete,
  MissionCard,
} from "@/features/child/components/lesson/lesson-steps";
import {
  type PlanetTime as TimeToday,
  closedBy,
  getPlanetTime,
} from "@/features/child/api/planet-time-api";
import { PlanetBadge } from "@/features/child/components/lesson/planet";
import { SpaceBackground } from "@/shared/components/space-background";
import { type StoryJourney, getStoryJourney } from "@/features/child/api/story-api";
import { chosenStory } from "@/features/child/utils/story-choice";
import { getVideoStory } from "@/features/child/api/story-planet-api";
import { CloseGlyph } from "@/features/child/components/lesson/story-icons";
import { type Lesson, useJourney } from "@/features/child/hooks/use-journey";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { ChildLessonDock } from "@/features/child/components/child-lesson-bubble";
import { PlanetClock, PlanetTime, TimeUp } from "@/features/child/components/lesson/planet-time";

// C-area lesson journey (KAN-39, FR-STORY-002): Figma "Child World · 6–8", section 5. A story,
// its decision challenge, a learning activity, then the real-life mission the story gives, and
// "Lesson complete". Always the dark scene; it draws its own header (`bare`). The story comes from
// memory (`openStory`), not the address. The way in is the Space home and its planets (sections 3
// and 4), which come with their APIs. A Character story is a story too: the Manners planet plays
// Character lessons (section 13, `/manners`), as the API counts them.

type StoryData = {
  childId: string;
  /** The child's space buddy; the design's cat when none was chosen on this device. */
  pet: Pet;
  journey: ApiResult<StoryJourney>;
  /** Today's minutes on the Story planet. */
  time: TimeToday | undefined;
};

/** Reads the story and where the child stopped. */
export async function loader({ params }: LoaderFunctionArgs): Promise<StoryData | Response> {
  const session = getSession();
  // The child area's own check runs beside this loader, not before it.
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);
  const storyId = chosenStory();
  if (!storyId) return redirect(`/${params.locale}/today`);

  const [time, journey, video] = await Promise.all([
    getPlanetTime(session.token, child.id, "story"),
    getStoryJourney(session.token, storyId, child.id),
    getVideoStory(session.token, child.id, storyId),
  ]);
  // A story with a video is watched on the Story planet (section 11).
  if (video.ok && video.data) return redirect(`/${params.locale}/story`);
  return {
    childId: child.id,
    pet: chosenPet(child.id) ?? "cat",
    journey,
    time,
  };
}

/** The story's journey, or that its time is over. */
export function Component() {
  const { childId, pet, journey, time } = useLoaderData<StoryData>();
  const timeUp = time && closedBy(time);
  const { dict, locale } = useI18n();
  if (timeUp) {
    return (
      <div className="child-world" data-theme="dark">
        <PageTitle title={dict.story.lesson} />
        <TimeUp childId={childId} pet={pet} planet="story" closed={timeUp} />
      </div>
    );
  }
  return (
    <div className="child-world" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={journey.ok ? journey.data.title : dict.story.lesson} />
      {journey.ok ? (
        // A new story starts a new journey.
        <PlanetTime childId={childId} pet={pet} planet="story" first={time}>
          <Journey key={journey.data.storyId} childId={childId} pet={pet} journey={journey.data} />
        </PlanetTime>
      ) : (
        <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 px-4 py-8">
          {/* No story for this child: not published, or for another age (the API answers 404). */}
          {journey.error.kind === "not-found" ? (
            <EmptyState
              headingLevel={1}
              title={dict.notFound.title}
              description={dict.notFound.body}
              action={
                <Link to={`/${locale}/today`} className={buttonClasses("fun")}>
                  {dict.story.backToSpace}
                </Link>
              }
            />
          ) : (
            <LoadFailed />
          )}
        </main>
      )}
    </div>
  );
}

type JourneyProps = { childId: string; pet: Pet; journey: StoryJourney };

/** The story's screens, one after the other. */
function Journey({ childId, pet, journey }: JourneyProps) {
  const lesson = useJourney(childId, journey);
  return (
    <>
      <SpaceJourney journey={journey} lesson={lesson} />
      <ChildLessonDock pet={pet} />
    </>
  );
}

/** Section 5's look: the journey bar in a header, the step, and its action under it. */
function SpaceJourney({ journey, lesson }: { journey: StoryJourney; lesson: Lesson }) {
  const { dict, locale } = useI18n();
  const t = dict.story;
  const { state, dispatch, headingRef, finishStory, mission } = lesson;
  const next = () => dispatch({ type: "next" });
  const home = `/${locale}/today`;
  // The design's main action: 360px, the whole width on phones.
  const action = "w-full md:w-90";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[90rem] flex-col gap-4 px-4 py-4 md:gap-7 md:px-12 md:py-8">
      {state.screen !== "complete" && (
        <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 md:gap-4">
          <Link
            to={home}
            aria-label={t.exit}
            className="grid size-12 place-items-center justify-self-start rounded-full border border-[var(--cw-glass-border)] bg-[var(--cw-glass-fill)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus md:size-14"
          >
            <CloseGlyph className="size-6" />
          </Link>
          <JourneyBar
            screen={state.screen}
            labels={{ list: t.stepsLabel, steps: t.steps, status: t.stepStatus }}
          />
          <span className="flex items-center gap-2 justify-self-end">
            <PlanetClock inline />
            <PlanetBadge domain={mission.domain} />
          </span>
        </header>
      )}

      <section className="flex flex-1 flex-col items-center justify-center gap-4 md:gap-6">
        {state.screen === "story" && (
          <EmptyStage name={t.steps.story} shape="video" headingRef={headingRef} />
        )}
        {state.screen === "decision" &&
          (journey.challenge ? (
            <DecisionStep
              challenge={journey.challenge}
              choice={state.choice}
              onChoose={(choice) => dispatch({ type: "choose", choice })}
              headingRef={headingRef}
            />
          ) : (
            <EmptyStage name={t.steps.decision} shape="pad" headingRef={headingRef} />
          ))}
        {state.screen === "activity" && (
          <EmptyStage name={t.steps.activity} shape="pad" headingRef={headingRef} />
        )}
        {state.screen === "mission" && (
          <MissionCard
            mission={mission}
            labels={{ atHome: t.missionAtHome, askGrownUp: t.askGrownUp }}
            headingRef={headingRef}
          />
        )}
        {state.screen === "complete" && (
          <LessonComplete domain={mission.domain} title={t.complete} headingRef={headingRef} />
        )}
      </section>

      <div className="flex flex-col items-center gap-3">
        {state.screen === "activity" && state.completeFailed && (
          <div className="w-full max-w-xl">
            <AlertBanner tone="danger">{t.saveFailed}</AlertBanner>
          </div>
        )}
        {(state.screen === "story" || (state.screen === "decision" && !journey.challenge)) && (
          <Button variant="fun" className={action} onClick={next}>
            {t.next}
          </Button>
        )}
        {state.screen === "decision" && journey.challenge && (
          <Button
            variant="fun"
            className={action}
            disabled={state.choice === undefined}
            onClick={next}
          >
            {t.check}
          </Button>
        )}
        {state.screen === "activity" && (
          <Button
            variant="fun"
            className={action}
            loading={state.completing}
            onClick={() => void finishStory()}
          >
            {t.next}
          </Button>
        )}
        {state.screen === "mission" && (
          // "Do it later" also ends the lesson: the mission stays open for the grown-up to observe.
          // On phones the two actions stack, as in the design.
          <div className="flex w-full flex-col items-center gap-3 md:w-auto md:flex-row">
            <Button variant="fun" className="w-full md:w-75" onClick={next}>
              {t.didIt}
            </Button>
            <Button variant="ghost" onClick={next}>
              {t.later}
            </Button>
          </div>
        )}
        {state.screen === "complete" && (
          <Link to={home} className={`${buttonClasses("fun")} ${action}`}>
            {t.backToSpace}
          </Link>
        )}
      </div>
    </main>
  );
}
