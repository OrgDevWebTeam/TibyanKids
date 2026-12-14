import { type FamilyMission } from "./missions-api";

// Which missions belong to today, as the dashboard and Family Tasks show them (Figma "Parent
// Dashboard": Today's tasks and Pending observations). Days follow the device's clock.

function sameDay(iso: string, now: Date): boolean {
  const date = new Date(iso);
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

/** Given today, or answered today. */
export function todaysMissions(missions: FamilyMission[], now: Date): FamilyMission[] {
  return missions.filter(
    (mission) =>
      sameDay(mission.assignedAt, now) ||
      (mission.completedAt !== undefined && sameDay(mission.completedAt, now)),
  );
}

/** Still open from an earlier day: the parent can answer, and it still counts toward growth. */
export function pendingFromEarlier(missions: FamilyMission[], now: Date): FamilyMission[] {
  return missions.filter(
    (mission) => mission.status === "pending" && !sameDay(mission.assignedAt, now),
  );
}

const dayOf = (iso: string) => new Date(iso).toDateString();

/**
 * The dashboard's Pending observations: the open missions of the latest earlier day, and the others
 * behind "1 more from Saturday". `restDay` is the day of the others when they share one.
 */
export function splitPending(pending: FamilyMission[]): {
  latest: FamilyMission[];
  rest: FamilyMission[];
  restDay?: Date;
} {
  const newest = pending.reduce<FamilyMission | undefined>(
    (last, mission) => (!last || mission.assignedAt > last.assignedAt ? mission : last),
    undefined,
  );
  if (!newest) return { latest: [], rest: [] };
  const day = dayOf(newest.assignedAt);
  const latest = pending.filter((mission) => dayOf(mission.assignedAt) === day);
  const rest = pending.filter((mission) => dayOf(mission.assignedAt) !== day);
  const restDays = new Set(rest.map((mission) => dayOf(mission.assignedAt)));
  const [first] = rest;
  return restDays.size === 1 && first
    ? { latest, rest, restDay: new Date(first.assignedAt) }
    : { latest, rest };
}

/** How many of today's missions the parent has answered. */
export function dayProgress(today: FamilyMission[]): { done: number; total: number } {
  return {
    done: today.filter((mission) => mission.status === "completed").length,
    total: today.length,
  };
}
