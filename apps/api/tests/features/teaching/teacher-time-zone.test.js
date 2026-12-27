// A teacher and a family in different countries (docs/contracts/lessons.md, Times and time zones):
// each reads the same lesson at their own hour. Amman is UTC+3 all year; New York is UTC-5 or -4,
// so what depends on the season is worked out from the instant.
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
import Notification from "../../../src/features/accounts/models/Notification.js";
import { addDays, clockAt, dayOf, instantAt } from "../../../src/shared/days.js";
import { weekdayOf } from "../../../src/features/tasks/services/planDay.js";
import { lessonTimes } from "../../../src/features/teaching/services/lessonRoom.js";
import { covers, moveWindows } from "../../../src/features/teaching/services/teacherZone.js";
import { toClock } from "../../../src/features/teaching/services/weeklyTime.js";

const AMMAN = "Asia/Amman";
const NEW_YORK = "America/New_York";

describe("a teacher in Jordan and a family in the US", () => {
  let admin;
  let teacher;
  let parent;
  let child;
  // 1 PM in New York, three days from now, and what it is in Amman
  const day = addDays(dayOf(new Date(), NEW_YORK), 3);
  const startsAt = instantAt(day, 13 * 60, NEW_YORK);
  const there = clockAt(startsAt, AMMAN);
  const start = toClock(there.minute);
  const weekday = weekdayOf(there.date);

  before(async () => {
    await startTestApp();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  const call = (url, method, who, body) => api(url, { method, token: who.token, body });
  const read = async (url, who) => {
    const res = await api(url, { token: who.token });
    assert.equal(res.status, 200, url);
    return res.json;
  };
  const move = (who, timeZone) => call("/teacher/settings", "PATCH", who, { timeZone });
  const assign = (who) =>
    call("/admin/teacher-assignments", "POST", admin, { teacherId: who.id, childId: child.id });
  const open = (who, windows) => call("/teacher/availability", "PUT", who, { windows });
  const evening = [{ weekday, start: "18:00", end: "24:00" }];
  const book = (body, who = teacher) =>
    call(`/children/${child.id}/bookings`, "POST", parent, {
      teacherId: who.id,
      weekday,
      start,
      ...body,
    });
  const teachers = async () => (await read(`/children/${child.id}/teachers`, parent)).teachers;

  beforeEach(async () => {
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await createChild(parent.token);
    const consent = { childId: child.id, status: "granted", policyVersion: "v1" };
    assert.equal((await call("/consents", "POST", parent, consent)).status, 201);
    assert.equal((await assign(teacher)).status, 201);
    assert.equal((await move(teacher, AMMAN)).status, 200);
    assert.equal((await open(teacher, evening)).status, 200);
    await call("/families/me", "PATCH", parent, { timeZone: NEW_YORK });
  });

  it("books 1 PM in New York at the teacher's evening hour in Amman", async () => {
    const [found] = await teachers();
    const slot = found.freeSlots.find((item) => item.startsAt === startsAt.toISOString());
    assert.deepEqual([slot.weekday, slot.start, found.timeZone], [weekday, start, AMMAN]);
    assert.equal((await book({ timeZone: AMMAN })).status, 201);

    const [mine] = (await read(`/children/${child.id}/bookings`, parent)).bookings;
    assert.equal(clockAt(new Date(mine.nextLesson.startsAt), NEW_YORK).minute, 13 * 60);
    const [theirs] = (await read("/teacher/bookings", teacher)).bookings;
    assert.deepEqual([theirs.weekday, theirs.start, theirs.timeZone], [weekday, start, AMMAN]);
  });

  it("tells each side its own hour", async () => {
    const asked = await api(`/children/${child.id}/bookings`, {
      method: "POST",
      token: parent.token,
      body: { teacherId: teacher.id, weekday, start },
      keepPending: true,
    });
    const accept = { title: "Al-Fil", url: "https://meet.google.com/zon-eeee-abc" };
    const path = `/teacher/bookings/${asked.json.booking.id}/accept`;
    assert.equal((await call(path, "PATCH", teacher, accept)).status, 200);
    const said = async (userId, type) => {
      const { title, details } = await Notification.findOne({ userId, type }).lean();
      return `${title.en} ${details?.en ?? ""}`;
    };
    assert.match(await said(parent.userId, "lesson_accepted"), /1:00 PM/);
    const hour = `${(there.minute / 60) % 12}:00 PM`;
    assert.ok((await said(teacher.id, "lesson_booked")).includes(hour));
  });

  it("keeps the hours and the lessons at the same moments when the teacher moves", async () => {
    assert.equal((await book()).status, 201);
    const before = (await teachers())[0].freeSlots.map((slot) => slot.startsAt);
    assert.equal((await move(teacher, NEW_YORK)).json.settings.timeZone, NEW_YORK);

    const [found] = await teachers();
    assert.equal(found.timeZone, NEW_YORK);
    assert.deepEqual(
      found.freeSlots.map((slot) => slot.startsAt),
      before,
    );
    // The teacher now reads the lesson at 1 PM too, in the list, the dashboard and the hours
    const [booking] = (await read("/teacher/bookings", teacher)).bookings;
    assert.deepEqual(
      [booking.weekday, booking.start, booking.timeZone, booking.nextLesson.day],
      [weekdayOf(day), "13:00", NEW_YORK, day],
    );
    const dashboard = await read("/teacher/dashboard", teacher);
    assert.equal(dashboard.timeZone, NEW_YORK);
    assert.deepEqual([dashboard.sessions[0].date, dashboard.sessions[0].start], [day, "13:00"]);

    // The lesson is inside the moved hours, so they can be saved as they are
    const hours = await read("/teacher/availability", teacher);
    assert.equal((await open(teacher, hours.windows)).status, 200);
    assert.equal((await open(teacher, [])).status, 409);
    // Moving back gives the hours back
    await move(teacher, AMMAN);
    assert.deepEqual((await read("/teacher/availability", teacher)).windows, evening);
  });

  it("sees a clash between lessons booked in different zones", async () => {
    assert.equal((await book()).status, 201);
    await move(teacher, NEW_YORK);
    const same = { weekday: weekdayOf(day), start: "13:00" };
    assert.equal((await book(same)).status, 409);

    // The same clock time as the first lesson, in another zone, is another moment
    assert.equal((await book({ weekday, start })).status, 201);

    // A teacher elsewhere: the child is busy at that moment
    const other = await makeStaff("teacher");
    await assign(other);
    await move(other, "Europe/London");
    const london = clockAt(startsAt, "Europe/London");
    const there = { weekday: weekdayOf(london.date), start: toClock(london.minute) };
    assert.equal((await book(there, other)).status, 409);
  });

  it("refuses a time read before the teacher moved", async () => {
    await move(teacher, NEW_YORK);
    assert.equal((await book({ timeZone: AMMAN })).status, 409);
  });

  it("never shows the teacher where the family is", async () => {
    await call("/families/me", "PATCH", parent, { timeZone: "America/Chicago" });
    await book();
    for (const url of ["/teacher/bookings", "/teacher/dashboard", "/teacher/settings"]) {
      assert.ok(!JSON.stringify(await read(url, teacher)).includes("Chicago"), url);
    }
  });
});

describe("hours and zones", () => {
  it("cuts moved hours at midnight and joins them again", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const hours = [{ weekday: 0, start: 2 * 60, end: 10 * 60 }];
    const moved = moveWindows(hours, AMMAN, NEW_YORK, now);
    assert.deepEqual(moved, [
      { weekday: 0, start: 0, end: 2 * 60 },
      { weekday: 6, start: 18 * 60, end: 24 * 60 },
    ]);
    assert.deepEqual(moveWindows(moved, NEW_YORK, AMMAN, now), hours);
    assert.ok(covers(moved, { weekday: 6, start: 23 * 60 + 45, minutes: 30 }));
    assert.ok(!covers(moved, { weekday: 0, start: 90, minutes: 60 }));
  });

  it("keeps the teacher's hour on the day the clocks change", () => {
    // 14 March 2027: New York goes from 2 AM to 3 AM
    const booking = { weekday: 0, start: 10 * 60, minutes: 30, timeZone: NEW_YORK };
    const { startsAt } = lessonTimes(booking, "2027-03-14");
    assert.equal(startsAt.toISOString(), "2027-03-14T14:00:00.000Z");
    assert.deepEqual(clockAt(startsAt, NEW_YORK), { date: "2027-03-14", minute: 10 * 60 });
  });
});
