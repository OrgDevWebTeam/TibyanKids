// What a family's plan allows, as a platform admin set it (docs/contracts/admin-plans.md, "Limits")
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  api,
  createChild,
  makeStaff,
  registerParent,
  startTestApp,
  stopTestApp,
} from "../../helpers/api.js";

const { default: BillingAccount } =
  await import("../../../src/features/billing/models/BillingAccount.js");
const { default: Booking } = await import("../../../src/features/teaching/models/Booking.js");
const { default: Child } = await import("../../../src/features/children/models/Child.js");
const { default: GroupEnrollment } =
  await import("../../../src/features/teaching/models/GroupEnrollment.js");
const { default: GroupSession } =
  await import("../../../src/features/teaching/models/GroupSession.js");
const { default: PlanSettings } =
  await import("../../../src/features/billing/models/PlanSettings.js");
const { default: PlanetTime } = await import("../../../src/features/progress/models/PlanetTime.js");
const { default: QuranSession } =
  await import("../../../src/features/quran/models/QuranSession.js");
const { default: TeacherNote } =
  await import("../../../src/features/teaching/models/TeacherNote.js");
const { planFrom } = await import("../../../src/features/billing/services/plans.js");
const { DEFAULT_PLAN_VALUES, completeValues, onEachPlanet } =
  await import("../../../src/features/billing/services/planLines.js");
// Before startTestApp takes the free plan's limits away for the other tests
const FREE_AT_FIRST = completeValues().free.limits;
const { limitsOfFamily } = await import("../../../src/features/billing/services/planLimits.js");
const { makeSessionNotes } =
  await import("../../../src/features/teaching/services/sessionNotes.js");
const { onPlanet, planetTime } =
  await import("../../../src/features/progress/services/planetTime.js");
const { planChanges, syncPlanLessons } =
  await import("../../../src/features/teaching/services/planLessons.js");

const DAY = 24 * 60 * 60 * 1000;

/** Saves limits for a plan ("free" or a key), as the admin page does. */
async function limit(key, limits) {
  const values = completeValues((await PlanSettings.findById("plans").lean())?.values);
  const plan = key === "free" ? values.free : values.plans.find((item) => item.key === key);
  plan.limits = { ...plan.limits, ...limits };
  await PlanSettings.updateOne(
    { _id: "plans" },
    { $set: { values }, $inc: { version: 1 } },
    { upsert: true },
  );
}

const CUSTOM = {
  key: "custom",
  cycle: "monthly",
  children: 2,
  planets: { quran: 30, faith: 5 },
  oneToOne: 6,
  groupSessions: 1,
  teacherReview: true,
  levelUp: false,
};

const subscribe = (familyId, plan, extra = {}) =>
  BillingAccount.updateOne(
    { familyId },
    {
      $set: {
        subscription: {
          status: "active",
          plan,
          periodStart: new Date(),
          periodEnd: new Date(Date.now() + 30 * DAY),
          anchorDay: 1,
          ...extra,
        },
      },
    },
    { upsert: true },
  );

describe("the limits of a plan", () => {
  let admin;
  let teacher;
  let parent;
  let child;
  let familyId;

  before(async () => {
    await startTestApp();
    await Promise.all([PlanetTime.init(), GroupEnrollment.init(), Booking.init()]);
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [PlanSettings, BillingAccount, Booking, GroupSession, GroupEnrollment]) {
      await Model.deleteMany({});
    }
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await addChild();
    familyId = (await Child.findById(child.id)).familyId;
  });

  async function addChild() {
    const made = await createChild(parent.token);
    const consent = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(consent.status, 201);
    return made;
  }
  const mine = (path, method = "GET", body) =>
    api(`/children/${child.id}${path}`, { method, token: parent.token, body });
  const refused = (res) => assert.deepEqual([res.status, res.json.error], [409, "plan_limit"]);
  const assign = () =>
    api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: child.id },
    });

  it("free gives only a look until an admin says something else", () => {
    assert.deepEqual(FREE_AT_FIRST, {
      children: 1,
      oneToOne: 0,
      groupSessions: 0,
      minutes: onEachPlanet(30),
      levelUp: false,
      teacherReview: false,
      placementTest: false,
    });
  });

  it("follow the plan the family has now, and the admin's last numbers", async () => {
    await subscribe(familyId, planFrom({ key: "starter", cycle: "monthly" }));
    const starter = await limitsOfFamily(familyId);
    assert.deepEqual([starter.children, starter.oneToOne, starter.shared], [1, 2, false]);
    await limit("starter", { children: 3 });
    assert.equal((await limitsOfFamily(familyId)).children, 3);
    // Over: free again
    await limit("free", { children: 7 });
    assert.equal((await limitsOfFamily(familyId, new Date(Date.now() + 40 * DAY))).children, 3);
    await subscribe(familyId, planFrom({ key: "starter", cycle: "monthly" }), {
      cancelledAt: new Date(),
    });
    assert.equal((await limitsOfFamily(familyId, new Date(Date.now() + 40 * DAY))).children, 7);
    // A custom plan gives what the parent picked, for each child
    await subscribe(familyId, planFrom(CUSTOM));
    assert.deepEqual(await limitsOfFamily(familyId), {
      children: 2,
      oneToOne: 6,
      groupSessions: 1,
      minutes: { quran: 30, arabic: 0, faith: 5, character: 0, story: 0 },
      placementTest: true,
      teacherReview: true,
      levelUp: false,
      shared: false,
    });
    // One from before there were picks: its sessions are for the family together
    const old = { ...planFrom(CUSTOM), trackList: ["quran"], sessions: 4 };
    delete old.picked;
    await subscribe(familyId, old);
    const own = await limitsOfFamily(familyId);
    assert.deepEqual(
      [own.children, own.oneToOne, own.minutes.quran, own.shared],
      [2, 4, null, true],
    );
  });

  it("a custom plan opens the planets it has, each for its own time", async () => {
    await subscribe(familyId, planFrom(CUSTOM));
    const at = (planet) => mine(`/planet-time/${planet}`, "POST");
    assert.deepEqual((await at("arabic")).json, {
      status: "success",
      limitMinutes: 0,
      usedSeconds: 0,
      over: true,
    });
    refused(await mine("/arabic/today"));
    assert.equal((await mine("/faith/lesson")).status, 200);
    assert.deepEqual(
      [(await at("quran")).json.limitMinutes, (await at("faith")).json.limitMinutes],
      [30, 5],
    );
  });

  it("read what a plan saved before there were limits says", () => {
    const old = structuredClone(DEFAULT_PLAN_VALUES);
    old.plans[1].items[0].count = 4;
    delete old.free.limits;
    const { plans, free } = completeValues(old);
    assert.deepEqual([plans[1].limits.children, plans[1].limits.oneToOne], [4, 4]);
    assert.deepEqual(free.limits, DEFAULT_PLAN_VALUES.free.limits);
  });

  it("children: no more than the plan, also at the same moment, and nobody is taken away", async () => {
    await limit("free", { children: 3 });
    // Nothing comes back when it is refused
    const add = () => createChild(parent.token);
    await Promise.all([add(), add(), add(), add()]);
    assert.equal(await Child.countDocuments({ familyId }), 3);
    await limit("free", { children: 1 });
    assert.equal((await api("/children", { token: parent.token })).json.count, 3);
    // A deleted or archived child leaves a place
    await limit("free", { children: 3 });
    await mine("/archive", "PATCH");
    await add();
    assert.equal(await Child.countDocuments({ familyId, status: { $ne: "archived" } }), 3);
  });

  it("children beyond the plan are locked: the ones added first stay open", async () => {
    await limit("free", { children: 3 });
    const second = await addChild();
    const third = await addChild();
    const { code } = (
      await api(`/children/${third.id}/child-login`, { method: "POST", token: parent.token })
    ).json;
    const login = await api("/auth/child-login", { method: "POST", body: { code } });
    assert.equal(login.status, 200);
    const own = () => api(`/children/${third.id}`, { token: login.json.token });
    assert.equal((await own()).status, 200);
    const unused = (
      await api(`/children/${second.id}/child-login`, { method: "POST", token: parent.token })
    ).json.code;

    await limit("free", { children: 1 });
    const locked = async () =>
      (await api("/families/me/plan", { token: parent.token })).json.lockedChildren;
    const call = (id, path = "", method = "GET", body) =>
      api(`/children/${id}${path}`, { method, token: parent.token, body });
    const isLocked = (res) => assert.deepEqual([res.status, res.json.error], [409, "child_locked"]);
    assert.deepEqual(await locked(), [second.id, third.id]);
    assert.equal((await mine("")).status, 200);
    isLocked(await call(second.id));
    isLocked(await call(second.id, "", "PATCH", { name: "Other" }));
    isLocked(await call(second.id, "/today"));
    isLocked(await call(second.id, "/pin/verify", "POST", { pin: "1234" }));
    isLocked(await call(second.id, "/child-login", "POST"));
    isLocked(await api(`/tasks?childId=${second.id}`, { token: parent.token }));
    isLocked(await api(`/content?childId=${second.id}`, { token: parent.token }));
    // The child's own device, and a QR made before
    assert.equal((await own()).status, 401);
    const scan = await api("/auth/child-login", { method: "POST", body: { code: unused } });
    assert.equal(scan.status, 401);
    // Another family's child is still not found, locked or not
    const other = await registerParent();
    const strange = await api(`/children/${second.id}`, { token: other.token });
    assert.equal(strange.status, 404);

    // A bigger plan opens the next one, and a child taken away leaves its place
    await limit("free", { children: 2 });
    assert.deepEqual(await locked(), [third.id]);
    assert.equal((await call(second.id)).status, 200);
    assert.equal((await call(second.id, "/archive", "PATCH")).status, 200);
    assert.deepEqual(await locked(), []);
    assert.equal((await own()).status, 200);
    // A locked child can still be deleted
    await limit("free", { children: 1 });
    const gone = await call(third.id, "", "DELETE", { confirmName: third.name });
    assert.equal(gone.status, 200);
  });

  it("tells the parent's pages what is left, from the admin's last save", async () => {
    const plan = async () => {
      const { status, json } = await api("/families/me/plan", { token: parent.token });
      assert.equal(status, 200);
      return json;
    };
    await limit("free", { ...FREE_AT_FIRST });
    const free = await plan();
    assert.equal(free.plan.key, "free");
    assert.deepEqual([free.canAddChild, free.canBookFor], [false, []]);
    assert.deepEqual(free.limits, {
      children: 1,
      oneToOne: 0,
      groupSessions: 0,
      levelUp: false,
      teacherReview: false,
      placementTest: false,
    });
    // The admin changes the plan: the next look says so
    await limit("free", { children: 2, oneToOne: 4, teacherReview: true });
    const more = await plan();
    assert.deepEqual([more.canAddChild, more.canBookFor], [true, [child.id]]);
    assert.equal(more.limits.teacherReview, true);
    // A paid plan has its own, until it ends
    await limit("free", { ...FREE_AT_FIRST });
    await subscribe(familyId, planFrom({ key: "family", cycle: "monthly" }));
    const paid = await plan();
    assert.deepEqual([paid.plan.key, paid.canAddChild], ["family", true]);
    await BillingAccount.updateOne({ familyId }, { $set: { "subscription.status": "ended" } });
    assert.equal((await plan()).plan.key, "free");
    assert.equal((await api("/families/me/plan", { token: teacher.token })).status, 403);
  });

  it("group sessions: so many a month for each child", async () => {
    await limit("free", { groupSessions: 1 });
    // Two in one month, and one in another
    const now = new Date();
    const next = (months, day) =>
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + months, day, 12));
    const [first, second, later] = await GroupSession.create(
      [next(1, 10), next(1, 20), next(2, 10)].map((startsAt, at) => ({
        teacherId: teacher.id,
        title: `Session ${at}`,
        subject: "quran",
        startsAt,
        endsAt: new Date(startsAt.getTime() + 45 * 60000),
        minutes: 45,
        seats: 5,
        meetingUrl: `https://meet.google.com/abc-defg-hi${"jkl"[at]}`,
      })),
    );
    const enroll = (session) => mine(`/group-sessions/${session._id}/enroll`, "POST");
    assert.equal((await enroll(first)).status, 201);
    refused(await enroll(second));
    const { sessions } = (await mine("/group-sessions")).json;
    assert.deepEqual(
      sessions.map((session) => session.inPlan),
      [false, false, true],
    );
    assert.equal((await enroll(later)).status, 201);
    // The seat given back can be used for the other one
    assert.equal((await mine(`/group-sessions/${first._id}/leave`, "PATCH")).status, 200);
    assert.equal((await enroll(second)).status, 201);
  });

  describe("one-to-one sessions", () => {
    beforeEach(async () => {
      const hours = await api("/teacher/availability", {
        method: "PUT",
        token: teacher.token,
        body: {
          windows: [1, 2, 3].map((weekday) => ({ weekday, start: "15:00", end: "18:00" })),
        },
      });
      assert.equal(hours.status, 200);
    });
    const book = (weekday = 1) =>
      mine("/bookings", "POST", { teacherId: teacher.id, weekday, start: "16:00" });
    /** The dates that take place, by month, of the months that are worked out. */
    const perMonth = async () => {
      const [booking] = await Booking.find({ childId: child.id, status: "active" }).lean();
      const byPlan = booking.skipped.filter((skip) => skip.by === "plan");
      return { booking, months: Map.groupBy(byPlan, (skip) => skip.date.slice(0, 7)) };
    };

    it("takes the first ones of each month, and refuses another weekly lesson", async () => {
      await limit("free", { oneToOne: 2 });
      const made = await book();
      assert.equal(made.status, 201, JSON.stringify(made.json));
      refused(await book(2));
      await syncPlanLessons(familyId);
      const { months } = await perMonth();
      // The next whole months: 4 or 5 of the weekday, less 2
      for (const dates of [...months.values()].slice(-2)) {
        assert.ok(dates.length === 2 || dates.length === 3, String(dates.length));
      }
      const { bookings } = (await mine("/bookings")).json;
      assert.ok(bookings[0].notInPlan.length >= 4);
      assert.deepEqual(bookings[0].cancelledDates, []);
      // A bigger plan gives them back
      await limit("free", { oneToOne: null });
      await syncPlanLessons(familyId);
      const settled = Date.now() + DAY;
      const left = (await perMonth()).booking.skipped.filter(
        (skip) => new Date(`${skip.date}T00:00:00Z`).getTime() > settled,
      );
      assert.equal(left.length, 0);
    });

    it("gives the last session once, also at the same moment", async () => {
      await limit("free", { oneToOne: 4 });
      const answers = await Promise.all([book(1), book(2), book(3)]);
      assert.deepEqual(answers.map(({ status }) => status).sort(), [201, 409, 409]);
      assert.equal(await Booking.countDocuments({ childId: child.id, status: "active" }), 1);
    });

    it("a smaller plan takes the sessions above it out, and keeps the weekly times", async () => {
      await limit("free", { oneToOne: 8 });
      assert.equal((await book()).status, 201);
      assert.equal((await book(2)).status, 201);
      refused(await book(3));
      await limit("free", { oneToOne: 1 });
      await syncPlanLessons(familyId);
      const lessons = await Booking.find({ childId: child.id, status: "active" }).lean();
      assert.equal(lessons.length, 2);
      // Each weekday is 4 or 5 times in a whole month, and one of them all is left
      const left = Map.groupBy(
        lessons.flatMap((lesson) => lesson.skipped),
        (skip) => skip.date.slice(0, 7),
      );
      const lastMonth = [...left.keys()].sort().at(-1);
      assert.ok(left.get(lastMonth).length >= 7);
    });

    it("a locked child has no lessons, and gets them back with the place", async () => {
      await limit("free", { children: 2, oneToOne: 8 });
      // The child of the other tests is added first, so a second one is locked
      const first = child;
      child = await addChild();
      assert.equal((await book()).status, 201);
      const soon = Date.now() + 2 * DAY;
      const taken = async () =>
        (await perMonth()).booking.skipped.filter(
          (skip) => new Date(`${skip.date}T00:00:00Z`).getTime() > soon,
        ).length;
      await syncPlanLessons(familyId);
      assert.equal(await taken(), 0);
      await limit("free", { children: 1 });
      await syncPlanLessons(familyId);
      assert.ok((await taken()) >= 8);
      const plan = (await api("/families/me/plan", { token: parent.token })).json;
      assert.deepEqual(plan.canBookFor, [first.id]);
      await limit("free", { children: 2 });
      await syncPlanLessons(familyId);
      assert.equal(await taken(), 0);
    });

    it("stops the lessons when a paid plan ends, and gives them back with a new one", async () => {
      await limit("free", { oneToOne: 0 });
      await subscribe(familyId, planFrom({ key: "family", cycle: "monthly" }));
      assert.equal((await book()).status, 201);
      const soon = Date.now() + 2 * DAY;
      const taken = async () =>
        (await perMonth()).booking.skipped.filter(
          (skip) => new Date(`${skip.date}T00:00:00Z`).getTime() > soon,
        ).length;
      await syncPlanLessons(familyId);
      const before = await taken();
      await BillingAccount.updateOne({ familyId }, { $set: { "subscription.status": "ended" } });
      await syncPlanLessons(familyId);
      assert.ok((await taken()) >= before + 8, "two months of lessons");
      await BillingAccount.updateOne({ familyId }, { $set: { "subscription.status": "active" } });
      await syncPlanLessons(familyId);
      assert.equal(await taken(), before);
    });

    it("refuses any with none in the plan, also the ones booked before it had a limit", async () => {
      assert.equal((await book()).status, 201);
      await limit("free", { oneToOne: 0 });
      await syncPlanLessons(familyId);
      assert.ok((await perMonth()).booking.skipped.length >= 8);
      refused(await book(2));
    });

    it("a cancelled lesson gives its place to a later one, and nothing changes within a day", () => {
      const now = new Date("2027-03-01T08:00:00Z");
      const booking = {
        weekday: 1,
        start: 16 * 60,
        minutes: 45,
        timeZone: "UTC",
        createdAt: new Date("2027-02-01T00:00:00Z"),
        skipped: [],
      };
      const march = (lesson) =>
        planChanges([lesson], 2, now)
          .filter(({ date }) => date.startsWith("2027-03"))
          .map(({ date, skip }) => [date, skip]);
      // Mondays 1, 8, 15, 22 and 29
      assert.deepEqual(march(booking), [
        ["2027-03-15", true],
        ["2027-03-22", true],
        ["2027-03-29", true],
      ]);
      const skipped = ["2027-03-15", "2027-03-22", "2027-03-29"].map((date) => ({
        date,
        by: "plan",
      }));
      assert.deepEqual(march({ ...booking, skipped }), []);
      assert.deepEqual(
        march({ ...booking, skipped: [...skipped, { date: "2027-03-08", by: "parent" }] }),
        [["2027-03-15", false]],
      );
      // Today's lesson was left out: too late to bring it back
      assert.deepEqual(
        march({ ...booking, skipped: [{ date: "2027-03-01", by: "plan" }, ...skipped] }),
        [["2027-03-15", false]],
      );
    });
  });

  it("planet time: stands still while the child is away, however short", async () => {
    await limit("free", { minutes: onEachPlanet(30) });
    const now = new Date("2027-03-01T10:00:00Z");
    const at = (seconds) => new Date(now.getTime() + seconds * 1000);
    const saved = await Child.findById(child.id);
    const says = async (seconds, arrived) =>
      (await onPlanet(saved, "faith", { arrived, now: at(seconds) })).usedSeconds;
    assert.equal(await says(0, true), 0);
    // Leaves after 5 seconds, and comes back 10 seconds later
    assert.equal(await says(5), 5);
    assert.equal(await says(15, true), 5);
    assert.equal(await says(35), 25);
    // The next day starts full
    assert.equal((await planetTime(saved, "faith", at(24 * 60 * 60))).usedSeconds, 0);
    // The route reads it from the body
    const beat = (body) => mine("/planet-time/quran", "POST", body);
    await beat({ arrived: true });
    await PlanetTime.collection.updateOne(
      { planet: "quran", childId: saved._id },
      { $set: { seenAt: new Date(Date.now() - 20_000) } },
    );
    assert.equal((await beat({ arrived: true })).json.usedSeconds, 0);
    await PlanetTime.collection.updateOne(
      { planet: "quran", childId: saved._id },
      { $set: { seenAt: new Date(Date.now() - 20_000) } },
    );
    assert.ok((await beat({})).json.usedSeconds >= 20);
  });

  it("planet time: adds up while the child is there, then the planet stays closed that day", async () => {
    await limit("free", { minutes: onEachPlanet(1) });
    const now = new Date("2027-03-01T10:00:00Z");
    const after = (seconds) => new Date(now.getTime() + seconds * 1000);
    const saved = await Child.findById(child.id);
    assert.deepEqual(await onPlanet(saved, "faith", { now }), {
      limitMinutes: 1,
      usedSeconds: 0,
      over: false,
    });
    assert.equal((await onPlanet(saved, "faith", { now: after(20) })).usedSeconds, 20);
    // Away for ten minutes
    assert.equal((await onPlanet(saved, "faith", { now: after(620) })).usedSeconds, 20);
    await onPlanet(saved, "faith", { now: after(640) });
    assert.equal((await onPlanet(saved, "faith", { now: after(660) })).over, true);
    assert.equal((await planetTime(saved, "faith", after(700))).over, true);
    assert.equal((await planetTime(saved, "faith", after(86400))).over, false);
    // Each planet has its own time, of the same length
    assert.deepEqual(await planetTime(saved, "arabic", after(700)), {
      limitMinutes: 1,
      usedSeconds: 0,
      over: false,
    });
  });

  it("planet time: the API opens no lesson without time, and without a limit only counts", async () => {
    assert.deepEqual((await mine("/planet-time/faith", "POST")).json, {
      status: "success",
      limitMinutes: null,
      usedSeconds: 0,
      over: false,
    });
    // Child growth shows it
    assert.equal(await PlanetTime.countDocuments({ childId: child.id }), 1);
    assert.equal((await mine("/planet-time/moon")).status, 404);
    await limit("free", { minutes: onEachPlanet(1) });
    for (const planet of ["faith", "character", "arabic", "quran"]) {
      assert.equal((await mine(`/planet-time/${planet}`, "POST")).json.over, false);
    }
    assert.equal((await mine("/faith/lesson")).status, 200);
    await PlanetTime.updateMany({ childId: child.id }, { $set: { seconds: 60 } });
    refused(await mine("/faith/lesson"));
    refused(await mine("/character/lesson"));
    refused(await mine("/arabic/today"));
    // Another family's child is not found
    const other = await registerParent();
    const path = `/children/${child.id}/planet-time/faith`;
    assert.equal((await api(path, { token: other.token })).status, 404);
  });

  it("planet time: each planet has the minutes the admin set for it, from the next answer on", async () => {
    await limit("free", {
      minutes: { quran: 30, arabic: 10, faith: 5, character: null, story: 15 },
    });
    const minutesOn = async (planet) =>
      (await mine(`/planet-time/${planet}`, "POST")).json.limitMinutes;
    const all = async () =>
      Object.fromEntries(
        await Promise.all(
          ["quran", "arabic", "faith", "character", "story"].map(async (planet) => [
            planet,
            await minutesOn(planet),
          ]),
        ),
      );
    assert.deepEqual(await all(), { quran: 30, arabic: 10, faith: 5, character: null, story: 15 });
    // The child is on the planet while the admin changes it
    await limit("free", { minutes: { ...onEachPlanet(20), quran: 45 } });
    assert.deepEqual(await all(), { ...onEachPlanet(20), quran: 45 });
  });

  it("planet time: a Quran session lasts as long as the plan's time, not 10 minutes", async () => {
    const MINUTE = 60_000;
    await limit("free", { minutes: { ...onEachPlanet(5), quran: 30 } });
    const { _id } = await QuranSession.create({
      familyId,
      childId: child.id,
      surah: 112,
      currentAyah: 1,
      startedAt: new Date(Date.now() - 25 * MINUTE),
      deadlineAt: new Date(Date.now() + MINUTE),
    });
    const beat = async () => (await mine("/planet-time/quran", "POST")).json;
    const running = async () => (await mine("/quran-sessions/current")).json.session;
    // 25 minutes in: the child is there, so it goes on
    assert.equal((await beat()).over, false);
    const { deadlineAt } = await QuranSession.findById(_id).lean();
    assert.ok(deadlineAt - Date.now() > 9 * MINUTE);
    assert.equal((await running()).id, String(_id));
    // Another planet does not keep it
    await QuranSession.updateOne({ _id }, { $set: { deadlineAt: new Date(Date.now() + MINUTE) } });
    await mine("/planet-time/faith", "POST");
    assert.ok((await QuranSession.findById(_id)).deadlineAt - Date.now() <= MINUTE);
    // The 30 minutes are used up
    await PlanetTime.updateOne(
      { childId: child.id, planet: "quran" },
      { $set: { seconds: 30 * 60 } },
    );
    assert.equal((await beat()).over, true);
    assert.equal(await running(), null);
    assert.equal((await QuranSession.findById(_id)).status, "incomplete");
    // One that has ended does not start again
    await limit("free", { minutes: onEachPlanet(60) });
    assert.equal((await beat()).over, false);
    assert.equal(await running(), null);
  });

  it("level increase: a teacher cannot move the child up, only set a first or a lower level", async () => {
    await assign();
    await limit("free", { levelUp: false });
    const status = async (level) =>
      (
        await api(`/teacher/children/${child.id}/level`, {
          method: "PATCH",
          token: teacher.token,
          body: { level },
        })
      ).status;
    assert.equal(await status("intermediate"), 200);
    assert.equal(await status("advanced"), 409);
    assert.equal(await status("beginner"), 200);
    await Child.updateOne({ _id: child.id }, { $set: { quranLevel: 0 } });
    const up = `/teacher/children/${child.id}/level-up`;
    const { eligibility } = (await api(`${up}?track=quran`, { token: teacher.token })).json;
    assert.deepEqual([eligibility.inPlan, eligibility.eligible], [false, false]);
    refused(
      await api(`${up}/confirm`, {
        method: "POST",
        token: teacher.token,
        body: { currentLevel: 0, confirm: true },
      }),
    );
    await limit("free", { levelUp: true });
    assert.equal(await status("intermediate"), 200);
  });

  it("placement test: in every paid plan, also one saved before it was a limit, not in the free one", () => {
    const old = structuredClone(completeValues());
    old.free.limits = { ...FREE_AT_FIRST };
    for (const plan of [old.free, ...old.plans]) delete plan.limits.placementTest;
    const { free, plans } = completeValues(old);
    assert.equal(free.limits.placementTest, false);
    assert.ok(plans.length > 0);
    assert.ok(plans.every((plan) => plan.limits.placementTest === true));
    // What an admin saved stays
    old.plans[0].limits.placementTest = false;
    old.free.limits.placementTest = true;
    const saved = completeValues(old);
    assert.deepEqual(
      [saved.free.limits.placementTest, saved.plans[0].limits.placementTest],
      [true, false],
    );
  });

  it("placement test: without it the child starts as a beginner, and takes it once the plan has it", async () => {
    await limit("free", { ...FREE_AT_FIRST });
    refused(await mine("/placement", "POST", { track: "arabic" }));
    assert.deepEqual((await mine("/placement")).json.tracks, []);
    // Every planet has its beginner content, and nothing is saved as a test's level
    const arabic = (await mine("/arabic/today")).json;
    assert.deepEqual([arabic.level, arabic.items.length], ["letters", 3]);
    const { progress, level } = (await mine("/planet-progress")).json;
    assert.equal(level.name, "beginner");
    assert.ok(progress.arabic.total > 0 && progress.quran.total > 0 && level.xpNeeded > 0);
    const day = (await mine("/today")).json.plan.items.map(({ kind }) => kind);
    assert.deepEqual(day, ["ayah", "arabic"]);
    const shown = async () => (await mine("")).json.child.level;
    assert.equal(await shown(), "beginner");
    const stored = await Child.findById(child.id).lean();
    assert.deepEqual([stored.arabicLevel, stored.quranLevel], [undefined, undefined]);

    await subscribe(familyId, planFrom({ key: "starter", cycle: "monthly" }));
    assert.equal(await shown(), null);
    const { tracks } = (await mine("/placement")).json;
    assert.deepEqual(
      tracks.map(({ track, status }) => [track, status]),
      [
        ["arabic", "not_started"],
        ["quran", "not_started"],
      ],
    );
    assert.equal((await mine("/arabic/today")).json.level, null);
    const started = await mine("/placement", "POST", { track: "arabic" });
    assert.equal(started.status, 201);
    // The plan ends during the test: it waits
    await BillingAccount.updateOne({ familyId }, { $set: { "subscription.status": "ended" } });
    const { id, item } = started.json.placement;
    refused(await mine(`/placement/${id}/answers`, "POST", { code: item.code, choice: "a" }));
  });

  it("teacher review: without it a finished session makes no note", async () => {
    const session = () =>
      QuranSession.create({
        familyId,
        childId: child.id,
        surah: 112,
        currentAyah: 1,
        status: "incomplete",
        startedAt: new Date(Date.now() - 20 * 60000),
        deadlineAt: new Date(Date.now() - 10 * 60000),
        endedAt: new Date(Date.now() - 10 * 60000),
      });
    await limit("free", { teacherReview: false });
    const first = await session();
    await makeSessionNotes();
    assert.equal(await TeacherNote.countDocuments({ childId: child.id }), 0);
    assert.ok((await QuranSession.findById(first._id)).notesMadeAt, "it is not tried again");
    await limit("free", { teacherReview: true });
    await session();
    await makeSessionNotes();
    assert.equal(await TeacherNote.countDocuments({ childId: child.id }), 1);
  });
});
