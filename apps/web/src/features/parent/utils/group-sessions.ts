import { type ApiResult } from "@/shared/api/client";
import {
  CANCEL_CLOSES_MINUTES,
  JOIN_OPENS_MINUTES,
  minutesTo,
} from "@/shared/utils/family-sessions";
import { type GroupSession } from "@/shared/api/group-sessions-api";

// The Sessions page lists the family's group sessions once each (Figma "Parent Dashboard", 14 ·
// Sessions, Upcoming group sessions), with the children each one is for. The API answers per child,
// so the answers are put together here.

/** A group session with the family's children who may join it, and those who have a seat. */
export type FamilyGroupSession = Omit<GroupSession, "enrolled" | "inPlan"> & {
  childIds: string[];
  seatedIds: string[];
  /** The children whose plan has no seat left in that month. */
  overPlanIds: string[];
};

export type ChildGroupAnswer = { childId: string; sessions: ApiResult<GroupSession[]> };

/**
 * The children's lists as one, soonest first. As in `mergeFamily`, a child the API refuses (403) or
 * no longer finds (404) has none, and any other failure fails the list.
 */
export function mergeGroupSessions(answers: ChildGroupAnswer[]): FamilyGroupSession[] | undefined {
  const found = new Map<string, FamilyGroupSession>();
  for (const { childId, sessions } of answers) {
    if (!sessions.ok) {
      if (sessions.error.kind === "forbidden" || sessions.error.kind === "not-found") continue;
      return undefined;
    }
    for (const { enrolled, inPlan, ...session } of sessions.data) {
      const known = found.get(session.id) ?? {
        ...session,
        childIds: [],
        seatedIds: [],
        overPlanIds: [],
      };
      known.childIds.push(childId);
      if (enrolled) known.seatedIds.push(childId);
      else if (!inPlan) known.overPlanIds.push(childId);
      found.set(session.id, known);
    }
  }
  return [...found.values()].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

/** Those to show: not over, and a session under way only for a family with a seat in it. */
export const groupSessionsNow = (sessions: FamilyGroupSession[], now: Date) =>
  sessions.filter(
    (session) =>
      Date.parse(session.endsAt) > now.getTime() &&
      (session.seatedIds.length > 0 || Date.parse(session.startsAt) > now.getTime()),
  );

/** Whether Join takes the place of "Booked": from 15 minutes before the start. */
export const joinOpens = (session: Pick<GroupSession, "startsAt">, now: Date) =>
  minutesTo(session.startsAt, now) <= JOIN_OPENS_MINUTES;

/** Whether the seats can still be given back: until 15 minutes before, as for a one-to-one. */
export const canLeave = (session: Pick<GroupSession, "startsAt">, now: Date) =>
  minutesTo(session.startsAt, now) >= CANCEL_CLOSES_MINUTES;

/** The children chosen at first: all of them, or as many as there are seats for. */
export const firstChosen = (session: FamilyGroupSession) =>
  withPlace(session).slice(0, session.seatsLeft);

/** The children a seat can be taken for with the plan the family has. */
export const withPlace = ({ childIds, overPlanIds }: FamilyGroupSession) =>
  childIds.filter((id) => !overPlanIds.includes(id));
