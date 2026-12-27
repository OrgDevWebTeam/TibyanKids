// Lesson times for a family in another time zone than the teacher (FE-08, docs/contracts/lessons.md).
// The platform and the teacher are in UTC in the tests. The family is in Auckland, always 12 or 13
// hours ahead, so a late lesson is on the family's next day.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import Family from "../../../src/features/accounts/models/Family.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import { addDays, dayOf } from "../../../src/shared/days.js";
import { weekdayOf } from "../../../src/features/tasks/services/planDay.js";

const AUCKLAND = "Pacific/Auckland";

describe("a family in another time zone", () => {
  let admin;
  let teacher;
  let parent;
  let child;
  // Three days from now, so it is always in time to cancel
  const date = addDays(dayOf(new Date(), "UTC"), 3);
  const weekday = weekdayOf(date);

  before(async () => {
    await startTestApp();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  const call = (url, method, who, body) => api(url, { method, token: who.token, body });
  const assign = (who) =>
    call("/admin/teacher-assignments", "POST", admin, { teacherId: who.id, childId: child.id });
  const open = (who) =>
    call("/teacher/availability", "PUT", who, {
      windows: [{ weekday, start: "22:00", end: "24:00" }],
    });
  const book = (start, who = teacher) =>
    call(`/children/${child.id}/bookings`, "POST", parent, { teacherId: who.id, weekday, start });
  const live = (timeZone) => call("/families/me", "PATCH", parent, { timeZone });
  const teachers = async () =>
    (await api(`/children/${child.id}/teachers`, { token: parent.token })).json;
  const bookings = async (token = parent.token) =>
    (await api(`/children/${child.id}/bookings`, { token })).json;

  beforeEach(async () => {
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await createChild(parent.token);
    const consent = { childId: child.id, status: "granted", policyVersion: "v1" };
    assert.equal((await call("/consents", "POST", parent, consent)).status, 201);
    assert.equal((await assign(teacher)).status, 201);
    assert.equal((await open(teacher)).status, 200);
  });

  it("reads the platform's time zone until the parent chooses one", async () => {
    // A family from before this field has none saved
    await Family.collection.updateMany({}, { $unset: { timeZone: "" } });
    assert.equal((await teachers()).familyTimeZone, "UTC");
    assert.equal((await bookings()).familyTimeZone, "UTC");
    await live(AUCKLAND);
    assert.equal((await teachers()).familyTimeZone, AUCKLAND);
    assert.equal((await bookings()).familyTimeZone, AUCKLAND);
    const profile = await api(`/children/${child.id}/teachers/${teacher.id}/profile`, {
      token: parent.token,
    });
    assert.equal(profile.json.familyTimeZone, AUCKLAND);
  });

  it("gives free slots as instants, and books the one that was shown", async () => {
    await live(AUCKLAND);
    const [slot, ...others] = (await teachers()).teachers[0].freeSlots;
    assert.deepEqual(slot, { weekday, start: "22:00", date, startsAt: `${date}T22:00:00.000Z` });
    assert.deepEqual(
      others.map(({ start }) => start),
      ["22:30", "23:00", "23:30"],
    );
    assert.equal(dayOf(new Date(slot.startsAt), AUCKLAND), addDays(date, 1));

    assert.equal((await book(slot.start)).status, 201);
    const [booking] = (await bookings()).bookings;
    assert.equal(booking.nextLesson.startsAt, slot.startsAt);
    // The booking itself stays in the teacher's time
    assert.deepEqual([booking.weekday, booking.start, booking.timeZone], [weekday, "22:00", "UTC"]);
    // The lesson does not move when the family does
    await live("America/New_York");
    assert.equal((await bookings()).bookings[0].nextLesson.startsAt, slot.startsAt);
  });

  it("leaves out what the teacher or the child already has", async () => {
    const other = await makeStaff("teacher");
    await assign(other);
    await open(other);
    assert.equal((await book("22:30", other)).status, 201);
    assert.equal((await book("23:00")).status, 201);
    const found = (await teachers()).teachers.find(({ id }) => id === teacher.id);
    assert.deepEqual(
      found.freeSlots.map(({ start }) => start),
      ["22:00", "23:30"],
    );
    // The child's lesson with another teacher is not told as this teacher's
    assert.deepEqual(found.taken, [{ weekday, start: "23:00" }]);
  });

  it("names the family's day to the parent, and the teacher's day to the teacher", async () => {
    await live(AUCKLAND);
    const { id } = (await book("23:00")).json.booking;
    const number = (day) => String(Number(day.slice(8)));
    const titleFor = async (userId) =>
      (await Notification.findOne({ userId, type: "lesson_cancelled" }).lean()).title.en;

    const path = `bookings/${id}/lessons`;
    assert.equal((await call(`/teacher/${path}/${date}/cancel`, "PATCH", teacher)).status, 200);
    assert.match(await titleFor(parent.userId), new RegExp(` ${number(addDays(date, 1))} `));

    const next = addDays(date, 7);
    const mine = await call(`/children/${child.id}/${path}/${next}/cancel`, "PATCH", parent);
    assert.equal(mine.status, 200);
    assert.match(await titleFor(teacher.id), new RegExp(` ${number(next)} `));
  });

  it("is seen by the child's own login, who cannot change it", async () => {
    await live(AUCKLAND);
    const made = await call(`/children/${child.id}/child-login`, "POST", parent);
    const login = await api("/auth/child-login", {
      method: "POST",
      body: { code: made.json.code },
    });
    assert.equal((await bookings(login.json.token)).familyTimeZone, AUCKLAND);
    assert.equal(
      (await call("/families/me", "PATCH", login.json, { timeZone: "UTC" })).status,
      403,
    );
  });

  it("keeps the family's time zone away from the teacher", async () => {
    await live(AUCKLAND);
    await book("22:00");
    for (const url of ["/teacher/bookings", "/teacher/children", "/teacher/settings"]) {
      const res = await api(url, { token: teacher.token });
      assert.equal(res.status, 200, url);
      assert.ok(!JSON.stringify(res.json).includes(AUCKLAND), url);
    }
  });
});
