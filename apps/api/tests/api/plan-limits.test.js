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
} from "../helpers/api.js";

const { default: BillingAccount } = await import("../../src/Models/BillingAccount.js");
const { default: Booking } = await import("../../src/Models/Booking.js");
const { default: Child } = await import("../../src/Models/Child.js");
const { default: GroupEnrollment } = await import("../../src/Models/GroupEnrollment.js");
const { default: GroupSession } = await import("../../src/Models/GroupSession.js");
const { default: PlanSettings } = await import("../../src/Models/PlanSettings.js");
const { default: PlanetTime } = await import("../../src/Models/PlanetTime.js");
const { default: QuranSession } = await import("../../src/Models/QuranSession.js");
const { default: TeacherNote } = await import("../../src/Models/TeacherNote.js");
const { DEFAULT_PLAN_VALUES, completeValues, planFrom } =
  await import("../../src/billing/plans.js");
const { limitsOfFamily } = await import("../../src/billing/planLimits.js");
const { makeSessionNotes } = await import("../../src/notes/sessionNotes.js");
const { onPlanet, planetTime } = await import("../../src/planets/planetTime.js");
const { planChanges, syncPlanLessons } = await import("../../src/teaching/planLessons.js");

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

  it("follow the plan the family has now, and the admin's last numbers", async () => {
    assert.equal((await limitsOfFamily(familyId)).children, null, "free has none at first");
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
      teacherReview: true,
      levelUp: false,
      shared: false,
    });
    // One from before there were picks: its sessions are for the family together
    const old = { ...planFrom(CUSTOM), trackList: ["quran"], sessions: 4 };
    delete old.picked;
    await subscribe(familyId, old);
    const own = await limitsOfFamily(familyId);
    assert.deepEqual([own.children, own.oneToOne, own.minutes, own.shared], [2, 4, null, true]);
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
    const { plans, free } = completeValues(old);
    assert.deepEqual([plans[1].limits.children, plans[1].limits.oneToOne], [4, 4]);
    assert.equal(free.limits.children, null);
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
      const { booking, months } = await perMonth();
      assert.equal(booking.planSessions, 2);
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

    it("keeps what was booked when the plan gets smaller", async () => {
      await limit("free", { oneToOne: 8 });
      assert.equal((await book()).status, 201);
      assert.equal((await book(2)).status, 201);
      refused(await book(3));
      await limit("free", { oneToOne: 1 });
      await syncPlanLessons(familyId);
      const lessons = await Booking.find({ childId: child.id, status: "active" }).lean();
      assert.equal(lessons.length, 2);
      // Eight a month still, so only a month with 9 or 10 loses the ones above it
      const most = Map.groupBy(
        lessons.flatMap((lesson) => lesson.skipped),
        (skip) => skip.date.slice(0, 7),
      );
      for (const dates of most.values()) assert.ok(dates.length <= 2);
    });

    it("refuses any with none in the plan, and leaves lessons from before alone", async () => {
      assert.equal((await book()).status, 201);
      await limit("free", { oneToOne: 0 });
      await syncPlanLessons(familyId);
      assert.equal((await perMonth()).booking.skipped.length, 0);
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
        planSessions: 2,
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

  it("planet time: adds up while the child is there, then the planet stays closed that day", async () => {
    await limit("free", { minutes: 1 });
    const now = new Date("2027-03-01T10:00:00Z");
    const after = (seconds) => new Date(now.getTime() + seconds * 1000);
    const saved = await Child.findById(child.id);
    assert.deepEqual(await onPlanet(saved, "faith", now), {
      limitMinutes: 1,
      usedSeconds: 0,
      over: false,
    });
    assert.equal((await onPlanet(saved, "faith", after(20))).usedSeconds, 20);
    // Away for ten minutes
    assert.equal((await onPlanet(saved, "faith", after(620))).usedSeconds, 20);
    await onPlanet(saved, "faith", after(640));
    assert.equal((await onPlanet(saved, "faith", after(660))).over, true);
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
    await limit("free", { minutes: 1 });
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
