// The parent's "Past sessions" (FE-08): GET /children/:id/sessions/past
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../helpers/api.js";
import AuditEvent from "../../src/Models/AuditEvent.js";
import Booking from "../../src/Models/Booking.js";
import Child from "../../src/Models/Child.js";
import Family from "../../src/Models/Family.js";
import GroupEnrollment from "../../src/Models/GroupEnrollment.js";
import GroupSession from "../../src/Models/GroupSession.js";
import { addDays, dayOf, startOfDay } from "../../src/summaries/days.js";
import { weekdayOf } from "../../src/planner/planDay.js";

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const HOUR = 60 * 60 * 1000;

describe("the parent's past sessions (FE-08)", () => {
  let teacher;
  let parent;
  let child;
  let familyId;
  // Always over, whatever time the tests run (they run in UTC)
  const yesterday = () => addDays(dayOf(new Date(), "UTC"), -1);
  const at = (day, hour) => new Date(startOfDay(day, "UTC").getTime() + hour * HOUR);

  before(startTestApp);
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [Booking, GroupSession, GroupEnrollment]) await Model.deleteMany({});
    await AuditEvent.collection.deleteMany({});
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await activeChild(parent);
    ({ familyId } = await Child.findById(child.id).lean());
  });

  const consent = (owner, c, status) =>
    api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: c.id, status, policyVersion: "v1" },
    });
  async function activeChild(owner) {
    const made = await createChild(owner.token);
    await consent(owner, made, "granted");
    return made;
  }

  /** A weekly lesson of yesterday's weekday, made 15 days ago: three lessons are over. */
  async function weekly(more = {}) {
    const { insertedId } = await Booking.collection.insertOne({
      childId: oid(child.id),
      familyId,
      teacherId: oid(teacher.id),
      assignmentId: oid("b".repeat(24)),
      weekday: weekdayOf(yesterday()),
      start: 60,
      minutes: 30,
      timeZone: "UTC",
      topic: "Short surahs",
      topics: [],
      skipped: [],
      status: "active",
      cancelledAt: null,
      createdAt: at(addDays(yesterday(), -14), 0),
      ...more,
    });
    return insertedId;
  }
  async function group({ startsAt = at(yesterday(), 5), seat = {}, ...more } = {}) {
    const { insertedId } = await GroupSession.collection.insertOne({
      teacherId: oid(teacher.id),
      title: "Arabic letters",
      subject: "arabic",
      startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR),
      minutes: 60,
      seats: 5,
      status: "active",
      ...more,
    });
    if (seat) {
      await GroupEnrollment.collection.insertOne({
        sessionId: insertedId,
        childId: oid(child.id),
        familyId,
        status: seat.cancelledAt ? "cancelled" : "active",
        cancelledAt: null,
        ...seat,
      });
    }
    return insertedId;
  }
  const past = (query = "", { who = parent, c = child } = {}) =>
    api(`/children/${c.id}/sessions/past${query}`, { token: who.token });
  const titles = async () => (await past()).json.sessions.map((session) => session.title);

  it("lists the weekly lessons and the group sessions together, newest first", async () => {
    const bookingId = await weekly();
    const groupId = await group();
    const res = await past();
    assert.equal(res.status, 200);
    const [first, second, ...older] = res.json.sessions;
    const by = { id: teacher.id, name: second.teacher.name };

    assert.deepEqual(first, {
      kind: "group",
      groupSessionId: String(groupId),
      startsAt: at(yesterday(), 5).toISOString(),
      endsAt: at(yesterday(), 6).toISOString(),
      title: "Arabic letters",
      subject: "arabic",
      joined: null,
      teacher: by,
    });
    assert.deepEqual(second, {
      kind: "weekly",
      bookingId: String(bookingId),
      date: yesterday(),
      startsAt: at(yesterday(), 1).toISOString(),
      endsAt: at(yesterday(), 1.5).toISOString(),
      title: "Short surahs",
      subject: null,
      joined: { teacher: false, child: false },
      teacher: by,
    });
    assert.deepEqual(
      older.map((lesson) => lesson.date),
      [addDays(yesterday(), -7), addDays(yesterday(), -14)],
    );
    // Never the link, and never another child
    assert.doesNotMatch(JSON.stringify(res.json), /meet|enroll|seats|children/i);
  });

  it("says who joined a weekly lesson", async () => {
    const bookingId = await weekly();
    const join = (actorRole, createdAt) =>
      AuditEvent.collection.insertOne({
        action: "lesson.joined",
        actorRole,
        targetType: "Booking",
        targetId: bookingId,
        createdAt,
      });
    await join("teacher", at(yesterday(), 1));
    await join("child", at(yesterday(), 1));
    await join("teacher", at(addDays(yesterday(), -7), 1));
    // Long after the lesson
    await join("parent", at(addDays(yesterday(), -7), 9));
    const joined = (await past()).json.sessions.map((lesson) => lesson.joined);
    assert.deepEqual(joined, [
      { teacher: true, child: true },
      { teacher: true, child: false },
      { teacher: false, child: false },
    ]);
  });

  it("keeps what happened before a cancel, and leaves out what did not happen", async () => {
    await weekly({
      topic: "ended",
      status: "cancelled",
      cancelledAt: at(addDays(yesterday(), -7), 9),
      skipped: [{ date: addDays(yesterday(), -14) }],
    });
    assert.deepEqual(await titles(), ["ended"]);
  });

  it("shows only the group sessions the child was in", async () => {
    const start = at(yesterday(), 5);
    await group({
      title: "left after it",
      seat: { cancelledAt: new Date(start.getTime() + HOUR) },
    });
    await group({ title: "left before it", seat: { cancelledAt: new Date(start - HOUR) } });
    await group({ title: "no seat", seat: null });
    await group({ title: "cancelled", status: "cancelled" });
    await group({ title: "tomorrow", startsAt: at(addDays(yesterday(), 2), 5) });
    assert.deepEqual(await titles(), ["left after it"]);
  });

  it("shows a session once when the seat was given back and taken again", async () => {
    const sessionId = await group();
    await GroupEnrollment.collection.insertOne({
      sessionId,
      childId: oid(child.id),
      familyId,
      status: "cancelled",
      cancelledAt: new Date(),
    });
    assert.equal((await titles()).length, 1);
  });

  it("counts the days where the family lives", async () => {
    // 01:00 in UTC is still the day before in New York
    await Family.updateOne({ _id: familyId }, { $set: { timeZone: "America/New_York" } });
    await weekly();
    const day = yesterday();
    const dates = async (from, to) =>
      (await past(`?from=${from}&to=${to}`)).json.sessions.map((lesson) => lesson.date);
    assert.deepEqual(await dates(addDays(day, -1), addDays(day, -1)), [day]);
    assert.deepEqual(await dates(day, day), []);
    assert.equal((await past()).json.familyTimeZone, "America/New_York");
  });

  it("checks the range", async () => {
    const today = dayOf(new Date(), "UTC");
    const { from, to } = (await past()).json;
    assert.deepEqual([from, to], [addDays(today, -28), today]);
    for (const query of [
      "?from=2026-01-02&to=2026-01-01",
      "?from=2026-01-01&to=2026-06-01",
      "?from=yesterday",
      "?from[$gt]=2026-01-01",
      "?child=1",
    ]) {
      assert.equal((await past(query)).status, 400, query);
    }
  });

  it("is only for the child's own parent, with consent", async () => {
    await weekly();
    const stranger = await registerParent();
    assert.equal((await past("", { who: stranger })).status, 404);
    assert.equal((await past("", { who: teacher })).status, 403);
    assert.equal((await past("", { who: {} })).status, 401);

    const sibling = await activeChild(parent);
    assert.deepEqual((await past("", { c: sibling })).json.sessions, []);

    await consent(parent, child, "withdrawn");
    assert.equal((await past()).status, 403);
  });
});
