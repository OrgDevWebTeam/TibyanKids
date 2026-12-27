import { JOURNEY_STEPS, type JourneyScreen, type JourneyState, stepState } from "./journey-state";

// The Manners planet (Figma "Child World · 6–8", section "13· Manners planet"): the lesson journey
// of a manners (character) story in the cockpit. Pure parts and the little the planet keeps on
// this device, so they are easy to test.

/** What the planet opens on: welcome back, the greeting of the day, or the journey's step. */
export type PlanetOpening = "welcome-back" | "greeting" | "steps";

/** A circle of CW/Mission progress: the design's done, current and not started. */
export type ProgressState = "done" | "current" | "not-started";

/** Where the planet keeps the last day it greeted each child: child id to a local "YYYY-MM-DD". */
export const PLANET_GREETINGS_STORAGE_NAME = "tibyan.planetGreetings.v1";

/** The device's day, "YYYY-MM-DD" in its own time zone (the greeting is once a day). */
export function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

// Storage can be missing or full (private windows, blocked site data): every access is guarded,
// and the child is greeted again next time.
function readGreetings(): Record<string, unknown> {
  try {
    const value = JSON.parse(
      localStorage.getItem(PLANET_GREETINGS_STORAGE_NAME) ?? "{}",
    ) as unknown;
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Whether this is the child's first visit of the day ("First visit of the day": the pet says hi
 * in the middle, then docks in the console), and marks the day as greeted.
 */
export function takeDailyGreeting(childId: string, day: string): boolean {
  const greetings = readGreetings();
  if (greetings[childId] === day) return false;
  try {
    localStorage.setItem(
      PLANET_GREETINGS_STORAGE_NAME,
      JSON.stringify({ ...greetings, [childId]: day }),
    );
  } catch {
    // Not kept: the child is greeted again next time.
  }
  return true;
}

/** A journey the child already moved in, and has not finished: "Welcome back" offers to resume. */
export function isUnderWay(state: JourneyState): boolean {
  return state.screen !== "complete" && (state.screen !== "story" || state.choice !== undefined);
}

/** The first screen: welcome back wins over the day's greeting, which is taken only when shown. */
export function planetOpening(state: JourneyState, takeGreeting: () => boolean): PlanetOpening {
  if (isUnderWay(state)) return "welcome-back";
  return takeGreeting() ? "greeting" : "steps";
}

/** The step the child stopped at, counted from 1 ("You stopped at step 3"). */
export function stoppedAtStep(screen: JourneyScreen): number {
  return screen === "complete" ? JOURNEY_STEPS.length : JOURNEY_STEPS.indexOf(screen) + 1;
}

/** The four circles: all not started while the pet says hi, then the journey's own states. */
export function progressStates(screen: JourneyScreen, started: boolean): ProgressState[] {
  return JOURNEY_STEPS.map((step) => {
    if (!started) return "not-started";
    const state = stepState(step, screen);
    return state === "next" ? "not-started" : state;
  });
}
