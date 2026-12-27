import { useEffect, useReducer, useRef } from "react";
import { useSession } from "@/shared/session/session-store";
import {
  type JourneyScreen,
  journeyReducer,
  saveJourney,
  savedJourney,
} from "@/features/child/utils/journey-state";
import { type StoryJourney, completeStory } from "@/features/child/api/story-api";

/**
 * The lesson journey of one child and story, for both of its looks (section 5's and the Manners
 * planet's): its state, kept so coming back resumes it, recording the finished story, and the
 * focus moving to each new screen's heading.
 */
export function useJourney(childId: string, journey: StoryJourney) {
  const session = useSession();
  const [state, dispatch] = useReducer(journeyReducer, undefined, () =>
    savedJourney(childId, journey.storyId, journey.challenge !== undefined),
  );
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownScreen = useRef<JourneyScreen>(state.screen);

  // The place is kept, so leaving the lesson and coming back resumes it.
  useEffect(() => saveJourney(childId, journey.storyId, state), [childId, journey.storyId, state]);

  // A new screen moves the focus to its heading; the first one keeps the page's normal start.
  useEffect(() => {
    if (shownScreen.current === state.screen) return;
    shownScreen.current = state.screen;
    headingRef.current?.focus();
  }, [state.screen]);

  async function finishStory() {
    if (session.status !== "signed-in") return;
    dispatch({ type: "complete-started" });
    const result = await completeStory(session.token, childId, journey.storyId);
    dispatch(
      result.ok ? { type: "complete-succeeded", ...result.data } : { type: "complete-failed" },
    );
  }

  return {
    state,
    dispatch,
    headingRef,
    finishStory,
    /** The mission the API gave, or the story's own before it is recorded. */
    mission: state.mission?.mission ?? journey.mission,
  };
}

export type Lesson = ReturnType<typeof useJourney>;
