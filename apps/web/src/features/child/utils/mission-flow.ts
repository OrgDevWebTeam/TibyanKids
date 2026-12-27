import { useEffect, useState } from "react";
import { type FamilyMission, type Meals } from "@/shared/api/missions-api";

// The child's side of a real-life mission (Figma "Child World · 6–8", section "6 · Mission flow").
// The child has no Done: the parent confirms the mission, or finishing its lesson does. So the
// pet's "Great job!" and its meal run when the child comes back to a mission done since last time.

/** great: the pet cheers. meal: the pet is fed. */
export type Cheer = "great" | "meal";

/** The frames' own "After delay": the check mark for 800ms, "Great job!" for 1200ms. */
export const GREAT_AFTER = 800;
export const MEAL_AFTER = 280 + 1200;
/** How long the last words stay (the design has no frame after them). */
export const CHEER_ENDS_AFTER = 400 + 3000;

/** Done for the child: the parent confirmed it, or its lesson is finished. "Not yet" is not done. */
export const isDoneForChild = (mission: FamilyMission) =>
  mission.childDoneAt === undefined ? mission.status === "completed" : mission.childDoneAt !== null;

/**
 * The child's list: a mission closed with "Not yet", or not done in time, is not there any more. What
 * is suggested to the parent never is.
 */
export const childMissions = (missions: FamilyMission[]) =>
  missions.filter(
    (mission) => !mission.forParent && (mission.status === "pending" || isDoneForChild(mission)),
  );

/**
 * How many are done, for "1 / 2". Undefined while the API cannot say it for every one of them, so
 * the button never shows a number that is too low.
 */
export function countDone(done: (boolean | undefined)[]): number | undefined {
  return done.includes(undefined) ? undefined : done.filter(Boolean).length;
}

const seenKey = (childId: string) => `tibyan-missions-done:${childId}`;

/** The missions the child has seen done on this device; null on the first visit. */
function readSeen(childId: string): string[] | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(seenKey(childId)) ?? "null");
    return Array.isArray(saved) ? saved.map(String) : null;
  } catch {
    return null;
  }
}

/** How many missions were done since the child last looked. None on the first visit. */
export const newlyDone = (done: readonly string[], seen: readonly string[] | null) =>
  seen ? done.filter((id) => !seen.includes(id)).length : 0;

type Steps = {
  cheer?: Cheer;
  /** The meals on the meter. They grow with the pet's "+1 meal", not before it. */
  meals?: Meals;
};

export type MissionFlow = ReturnType<typeof useMissionFlow>;

export function useMissionFlow(childId: string, given: FamilyMission[], meals?: Meals) {
  const done = given.filter(isDoneForChild).map((mission) => mission.id);
  const [fresh] = useState(() => newlyDone(done, readSeen(childId)));
  const before = meals && { ...meals, eaten: Math.max(0, meals.eaten - fresh) };
  /** The mission gave the pet a meal. */
  const ate = meals !== undefined && meals.eaten > (before?.eaten ?? 0);
  const [steps, setSteps] = useState<Steps>({ meals: before });

  const seen = done.join(",");
  useEffect(() => {
    try {
      localStorage.setItem(seenKey(childId), JSON.stringify(seen ? seen.split(",") : []));
    } catch {
      // No storage: the pet cheers no more than it would on a first visit
    }
  }, [childId, seen]);

  const total = meals?.total;
  const eaten = meals?.eaten;
  useEffect(() => {
    if (fresh === 0) return;
    const after = total === undefined || eaten === undefined ? undefined : { total, eaten };
    const timers = [
      setTimeout(() => setSteps((now) => ({ ...now, cheer: "great" })), GREAT_AFTER),
      setTimeout(() => setSteps({ cheer: "meal", meals: after }), GREAT_AFTER + MEAL_AFTER),
      setTimeout(
        () => setSteps((now) => ({ ...now, cheer: undefined })),
        GREAT_AFTER + MEAL_AFTER + CHEER_ENDS_AFTER,
      ),
    ];
    return () => timers.forEach(clearTimeout);
  }, [fresh, total, eaten]);

  return { missions: given, cheer: steps.cheer, ate, meals: steps.meals };
}
