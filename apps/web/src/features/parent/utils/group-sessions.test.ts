import { describe, expect, it } from "vitest";
import { type ApiErrorKind } from "@/shared/api/client";
import {
  type FamilyGroupSession,
  canLeave,
  firstChosen,
  groupSessionsNow,
  joinOpens,
  mergeGroupSessions,
} from "./group-sessions";
import { type GroupSession } from "@/shared/api/group-sessions-api";

const START = "2026-12-17T14:00:00.000Z";
const at = (iso: string) => new Date(iso);
const group = (id: string, over: Partial<GroupSession> = {}): GroupSession => ({
  id,
  title: "Arabic letters",
  subject: "arabic",
  ageBand: null,
  startsAt: START,
  endsAt: "2026-12-17T14:45:00.000Z",
  seatsLeft: 4,
  hasMeetingLink: false,
  teacherId: "t1",
  enrolled: false,
  inPlan: true,
  ...over,
});
const ok = (...data: GroupSession[]) => ({ ok: true as const, data });
const fail = (kind: ApiErrorKind) => ({ ok: false as const, error: { kind } });
const family = (over: Partial<FamilyGroupSession> = {}): FamilyGroupSession => {
  const [session] = mergeGroupSessions([
    { childId: "c1", sessions: ok(group("g1")) },
    { childId: "c2", sessions: ok(group("g1")) },
  ]) as [FamilyGroupSession];
  return { ...session, ...over };
};

describe("mergeGroupSessions", () => {
  it("offers a seat only to the children whose plan has one left that month", () => {
    const [session] = mergeGroupSessions([
      { childId: "c1", sessions: ok(group("g1", { inPlan: false })) },
      { childId: "c2", sessions: ok(group("g1")) },
      // Seated already: that seat is what the plan was used for
      { childId: "c3", sessions: ok(group("g1", { inPlan: false, enrolled: true })) },
    ]) as [FamilyGroupSession];
    expect(session.overPlanIds).toEqual(["c1"]);
    expect(firstChosen(session)).toEqual(["c2", "c3"]);
  });

  it("lists a session once, with its children and who has a seat, soonest first", () => {
    const later = group("g2", { startsAt: "2026-12-18T14:00:00.000Z" });
    const merged = mergeGroupSessions([
      { childId: "c1", sessions: ok(later, group("g1")) },
      { childId: "c2", sessions: ok(group("g1", { enrolled: true })) },
    ]);
    expect(merged?.map(({ id, childIds, seatedIds }) => ({ id, childIds, seatedIds }))).toEqual([
      { id: "g1", childIds: ["c1", "c2"], seatedIds: ["c2"] },
      { id: "g2", childIds: ["c1"], seatedIds: [] },
    ]);
  });

  it("skips a child the API refuses, and fails on any other error", () => {
    const mine = { childId: "c1", sessions: ok(group("g1")) };
    expect(mergeGroupSessions([mine, { childId: "c2", sessions: fail("forbidden") }])).toHaveLength(
      1,
    );
    expect(mergeGroupSessions([mine, { childId: "c2", sessions: fail("server") }])).toBeUndefined();
  });
});

describe("a group session over time", () => {
  it("leaves the list at its start without a seat, and at its end with one", () => {
    const free = family();
    const booked = family({ seatedIds: ["c1"] });
    expect(groupSessionsNow([free, booked], at("2026-12-17T13:59:00.000Z"))).toHaveLength(2);
    expect(groupSessionsNow([free, booked], at("2026-12-17T14:10:00.000Z"))).toEqual([booked]);
    expect(groupSessionsNow([free, booked], at("2026-12-17T14:45:00.000Z"))).toEqual([]);
  });

  it("closes cancelling and opens Join 15 minutes before", () => {
    expect(canLeave(family(), at("2026-12-17T13:45:00.000Z"))).toBe(true);
    expect(canLeave(family(), at("2026-12-17T13:45:01.000Z"))).toBe(false);
    expect(joinOpens(family(), at("2026-12-17T13:44:00.000Z"))).toBe(false);
    expect(joinOpens(family(), at("2026-12-17T13:45:00.000Z"))).toBe(true);
  });
});

describe("firstChosen", () => {
  it("takes every child, or as many as there are seats", () => {
    expect(firstChosen(family())).toEqual(["c1", "c2"]);
    expect(firstChosen(family({ seatsLeft: 1 }))).toEqual(["c1"]);
  });
});
