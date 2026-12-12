// The teacher's settings (FE-08): language and theme, saved one at a time, and the time zone of
// their hours, shown but not changed yet.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../helpers/api.js";
import User from "../../src/Models/User.js";

describe("the teacher's settings", () => {
  before(startTestApp);
  after(stopTestApp);

  const settingsOf = (who) => api("/teacher/settings", { token: who.token });
  const change = (body, who) =>
    api("/teacher/settings", { method: "PATCH", token: who.token, body });

  it("starts in Arabic, light, in the platform's time zone", async () => {
    const teacher = await makeStaff("teacher");
    const res = await settingsOf(teacher);
    assert.equal(res.status, 200);
    assert.deepEqual(res.json.settings, { locale: "ar", theme: "light", timeZone: "UTC" });
  });

  it("saves only the setting sent", async () => {
    const teacher = await makeStaff("teacher");
    const english = await change({ locale: "en" }, teacher);
    assert.equal(english.status, 200);
    assert.deepEqual(english.json.settings, { locale: "en", theme: "light", timeZone: "UTC" });

    // Changing the theme leaves the language as it was, and the other way round
    const dark = await change({ theme: "dark" }, teacher);
    assert.deepEqual(dark.json.settings, { locale: "en", theme: "dark", timeZone: "UTC" });
    const arabic = await change({ locale: "ar" }, teacher);
    assert.deepEqual(arabic.json.settings, { locale: "ar", theme: "dark", timeZone: "UTC" });
    assert.deepEqual((await settingsOf(teacher)).json.settings, arabic.json.settings);
  });

  it("keeps the time zone of the teacher's hours, which cannot be changed yet", async () => {
    const teacher = await makeStaff("teacher");
    const hours = await api("/teacher/availability", {
      method: "PUT",
      token: teacher.token,
      body: { windows: [{ weekday: 1, start: "15:00", end: "17:00" }] },
    });
    assert.equal(hours.status, 200);
    assert.equal((await settingsOf(teacher)).json.settings.timeZone, hours.json.timeZone);

    assert.equal((await change({ timeZone: "Africa/Cairo" }, teacher)).status, 400);
    assert.equal((await settingsOf(teacher)).json.settings.timeZone, "UTC");
  });

  it("refuses unknown values and fields, and an empty change", async () => {
    const teacher = await makeStaff("teacher");
    for (const body of [
      {},
      { theme: "blue" },
      { locale: "fr" },
      { theme: { $ne: "" } },
      { theme: "dark", role: "platform_admin" },
      { preferences: { theme: "dark" } },
    ]) {
      assert.equal((await change(body, teacher)).status, 400, JSON.stringify(body));
    }
    const user = await User.findById(teacher.id).lean();
    assert.equal(user.role, "teacher");
    assert.equal(user.preferences.locale, "ar");
    assert.equal(user.preferences.theme, "light");
  });

  it("only ever changes the teacher's own settings", async () => {
    const teacher = await makeStaff("teacher");
    const other = await makeStaff("teacher");
    await change({ theme: "dark" }, teacher);
    assert.equal((await settingsOf(other)).json.settings.theme, "light");
  });

  it("is for teachers only", async () => {
    const parent = await registerParent();
    assert.equal((await settingsOf(parent)).status, 403);
    assert.equal((await change({ theme: "dark" }, parent)).status, 403);
    assert.equal((await api("/teacher/settings")).status, 401);
  });
});
