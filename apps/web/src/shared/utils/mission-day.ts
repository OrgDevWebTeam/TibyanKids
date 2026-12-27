import { type FamilyMission } from "@/shared/api/missions-api";

// Which missions belong to today, as the dashboard and Family Tasks show them (Figma "Parent
// Dashboard": Today's tasks and Pending observations). The API says which are today's, by the
// family's time zone; without that, the device's clock does.

/** Whether it was today, on this device's clock. */
function sameDay(iso: string, now: Date): boolean {
  const date = new Date(iso);
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

/** Whether the task was given today. */
const givenToday = (mission: FamilyMission, now: Date) =>
  mission.today ?? sameDay(mission.assignedAt, now);

// Family tasks are only suggested to the parents, and do not count
/** The tasks the child does. */
export const tasksOf = (missions: FamilyMission[]) => missions.filter((item) => !item.forParent);
/** The tasks for the parent. */
export const familyTasksOf = (missions: FamilyMission[]) =>
  missions.filter((item) => item.forParent);

/** Given today. A task from an earlier day counts for its own day, even answered today (Osama). */
export function todaysMissions(missions: FamilyMission[], now: Date): FamilyMission[] {
  return missions.filter((mission) => givenToday(mission, now));
}

/** The tasks of earlier days that are open, or were answered today. */
export function pendingFromEarlier(missions: FamilyMission[], now: Date): FamilyMission[] {
  // Answered ones stay, so the parent sees that it was saved
  return missions.filter(
    (mission) =>
      !mission.forParent &&
      !givenToday(mission, now) &&
      (mission.status === "pending" ||
        (mission.completedAt !== undefined && sameDay(mission.completedAt, now))),
  );
}

/** How many of these are still open. */
export const stillOpen = (missions: FamilyMission[]) =>
  missions.filter((mission) => mission.status === "pending").length;

/** The day of a moment. */
const dayOf = (iso: string) => new Date(iso).toDateString();

/** The open tasks of the latest day, and the others behind "more". */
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
