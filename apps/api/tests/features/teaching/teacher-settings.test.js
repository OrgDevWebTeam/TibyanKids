// The teacher's settings (FE-08): the language of the site, and the time zone of their hours,
// shown but not changed yet. The theme stays in the browser.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";
import User from "../../../src/features/accounts/models/User.js";

describe("the teacher's settings", () => {
  before(startTestApp);
  after(stopTestApp);

  const settingsOf = (who) => api("/teacher/settings", { token: who.token });
  const change = (body, who) =>
    api("/teacher/settings", { method: "PATCH", token: who.token, body });

  it("starts in Arabic, in the platform's time zone", async () => {
    const teacher = await makeStaff("teacher");
    const res = await settingsOf(teacher);
    assert.equal(res.status, 200);
    assert.deepEqual(res.json.settings, { locale: "ar", timeZone: "UTC" });
  });

  it("saves the language", async () => {
    const teacher = await makeStaff("teacher");
    const english = await change({ locale: "en" }, teacher);
    assert.equal(english.status, 200);
    assert.deepEqual(english.json.settings, { locale: "en", timeZone: "UTC" });
    assert.deepEqual((await settingsOf(teacher)).json.settings, english.json.settings);
  });

  it("saves the time zone, also before the teacher has hours", async () => {
    const teacher = await makeStaff("teacher");
    const moved = await change({ timeZone: "Africa/Cairo" }, teacher);
    assert.deepEqual(moved.json.settings, { locale: "ar", timeZone: "Africa/Cairo" });
    const hours = await api("/teacher/availability", { token: teacher.token });
    assert.deepEqual([hours.json.timeZone, hours.json.windows], ["Africa/Cairo", []]);
  });

  it("shows the time zone of the teacher's hours, and refuses one that is not a place", async () => {
    const teacher = await makeStaff("teacher");
    const hours = await api("/teacher/availability", {
      method: "PUT",
      token: teacher.token,
      body: { windows: [{ weekday: 1, start: "15:00", end: "17:00" }] },
    });
    assert.equal(hours.status, 200);
    assert.equal((await settingsOf(teacher)).json.settings.timeZone, hours.json.timeZone);

    assert.equal((await change({ timeZone: "+03:00" }, teacher)).status, 400);
    assert.equal((await settingsOf(teacher)).json.settings.timeZone, "UTC");
  });

  it("refuses unknown values and fields, and an empty change", async () => {
    const teacher = await makeStaff("teacher");
    for (const body of [
      {},
      { theme: "dark" },
      { locale: "fr" },
      { locale: { $ne: "" } },
      { locale: "en", role: "platform_admin" },
      { preferences: { locale: "en" } },
    ]) {
      assert.equal((await change(body, teacher)).status, 400, JSON.stringify(body));
    }
    const user = await User.findById(teacher.id).lean();
    assert.equal(user.role, "teacher");
    assert.equal(user.preferences.locale, "ar");
  });

  it("only ever changes the teacher's own settings", async () => {
    const teacher = await makeStaff("teacher");
    const other = await makeStaff("teacher");
    await change({ locale: "en" }, teacher);
    assert.equal((await settingsOf(other)).json.settings.locale, "ar");
  });

  it("is for teachers only", async () => {
    const parent = await registerParent();
    assert.equal((await settingsOf(parent)).status, 403);
    assert.equal((await change({ locale: "en" }, parent)).status, 403);
    assert.equal((await api("/teacher/settings")).status, 401);
  });
});
