import { useEffect, useState } from "react";
import { getSession } from "@/lib/session/session-store";
import { type FamilyMission, type Meals, markMissionDone } from "./missions-api";

// The child's side of a real-life mission (Figma "Child World · 6–8", section "6 · Mission flow"):
// Done, its check mark, the pet's "Great job!", then the pet's meal. The steps run only after the
// API saved the done.

/** great: the pet cheers over the pop-up. meal: the pop-up is closed and the pet is fed. */
export type Cheer = "great" | "meal";

/** The frames' own "After delay": the check mark for 800ms, "Great job!" for 1200ms. */
export const GREAT_AFTER = 800;
export const MEAL_AFTER = 280 + 1200;
/** How long the last words stay (the design has no frame after them). */
export const CHEER_ENDS_AFTER = 400 + 3000;

/** Done for the child: they said so, or the parent already answered. */
export const isDoneForChild = (mission: FamilyMission) =>
  mission.status === "completed" || Boolean(mission.childDoneAt);

/**
 * How many are done, for "1 / 2". Undefined while the API cannot say it for every one of them, so
 * the button never shows a number that is too low.
 */
export function countDone(done: (boolean | undefined)[]): number | undefined {
  return done.includes(undefined) ? undefined : done.filter(Boolean).length;
}

type Steps = {
  cheer?: Cheer;
  /** The meals on the meter. They grow with the pet's "+1 meal", not before it. */
  meals?: Meals;
  /** The meals the API answered with, waiting for that step. */
  next?: Meals;
  /** The last mission gave the pet a meal. */
  ate: boolean;
  /** Counts the saved missions, so each one starts the steps again. */
  turn: number;
};

export type MissionFlow = ReturnType<typeof useMissionFlow>;

export function useMissionFlow(childId: string, given: FamilyMission[], givenMeals?: Meals) {
  // What the child did since the page was read: mission id to when.
  const [done, setDone] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const [steps, setSteps] = useState<Steps>({ meals: givenMeals, ate: false, turn: 0 });

  useEffect(() => {
    if (steps.turn === 0) return;
    const timers = [
      setTimeout(() => setSteps((now) => ({ ...now, cheer: "great" })), GREAT_AFTER),
      setTimeout(
        () =>
          setSteps(({ meals, next, turn }) => ({
            cheer: "meal",
            meals: next ?? meals,
            ate: next !== undefined && next.eaten > (meals?.eaten ?? 0),
            turn,
          })),
        GREAT_AFTER + MEAL_AFTER,
      ),
      setTimeout(
        () => setSteps((now) => ({ ...now, cheer: undefined })),
        GREAT_AFTER + MEAL_AFTER + CHEER_ENDS_AFTER,
      ),
    ];
    return () => timers.forEach(clearTimeout);
  }, [steps.turn]);

  async function finish(mission: FamilyMission) {
    const session = getSession();
    if (session.status !== "signed-in" || saving) return;
    setSaving(mission.id);
    setFailed(undefined);
    const result = await markMissionDone(session.token, childId, mission.id);
    setSaving(undefined);
    if (!result.ok) {
      setFailed(mission.id);
      return;
    }
    setDone((now) => ({ ...now, [mission.id]: result.data.childDoneAt }));
    setSteps(({ meals, next, turn }) => ({
      meals: next ?? meals,
      next: result.data.meals,
      ate: false,
      turn: turn + 1,
    }));
  }

  return {
    missions: given.map((mission) => {
      const at = done[mission.id];
      return at ? { ...mission, childDoneAt: at } : mission;
    }),
    /** The mission being saved, and the one that could not be. */
    saving,
    failed,
    cheer: steps.cheer,
    ate: steps.ate,
    meals: steps.meals,
    finish,
  };
}
