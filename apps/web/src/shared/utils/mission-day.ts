import { type FamilyMission } from "@/shared/api/missions-api";

// Which missions belong to today, as the dashboard and Family Tasks show them (Figma "Parent
// Dashboard": Today's tasks and Pending observations). The API says which are today's, by the
// family's time zone; without that, the device's clock does.

function sameDay(iso: string, now: Date): boolean {
  const date = new Date(iso);
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

const givenToday = (mission: FamilyMission, now: Date) =>
  mission.today ?? sameDay(mission.assignedAt, now);

/**
 * Tasks are what the child does; family tasks are only suggested to the parents. The screens keep them
 * apart, and only tasks count in the day's and the week's progress.
 */
export const tasksOf = (missions: FamilyMission[]) => missions.filter((item) => !item.forParent);
export const familyTasksOf = (missions: FamilyMission[]) =>
  missions.filter((item) => item.forParent);

/** Given today. A task from an earlier day counts for its own day, even answered today (Osama). */
export function todaysMissions(missions: FamilyMission[], now: Date): FamilyMission[] {
  return missions.filter((mission) => givenToday(mission, now));
}

/**
 * From an earlier day and still open: the parent can answer, and it still counts toward growth.
 * One answered today stays too, with its answer, so the parent sees it was saved; the count of
 * open ones (`stillOpen`) leaves it out. A suggestion for the parent was for its own day only.
 */
export function pendingFromEarlier(missions: FamilyMission[], now: Date): FamilyMission[] {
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
