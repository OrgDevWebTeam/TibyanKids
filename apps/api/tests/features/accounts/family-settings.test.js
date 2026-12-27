// The parent's settings (FE-08): their account and the notification switches.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";
import Family from "../../../src/features/accounts/models/Family.js";
import User from "../../../src/features/accounts/models/User.js";

const SWITCHES = {
  dailyReminder: true,
  weeklyReport: true,
  teacherNotes: true,
  productNews: false,
};

describe("the parent's settings", () => {
  before(startTestApp);
  after(stopTestApp);

  const read = (who) => api("/families/me", { token: who.token });
  const save = (body, who) => api("/families/me", { method: "PATCH", token: who.token, body });
  const change = (body, who) =>
    api("/families/me/notifications", { method: "PATCH", token: who.token, body });
  const accountOf = async (who) => (await read(who)).json.account;
  const consentOf = async (who) =>
    (await User.findById(who.userId).lean()).preferences.productNewsConsentAt;

  describe("the account", () => {
    it("shows the account, and nothing secret", async () => {
      const parent = await registerParent();
      const res = await read(parent);
      assert.equal(res.status, 200);
      const { name, joinedAt, ...rest } = res.json.account;
      assert.match(name, /^Parent \d+$/);
      assert.ok(Math.abs(Date.now() - new Date(joinedAt)) < 60_000);
      assert.deepEqual(rest, {
        id: parent.userId,
        email: parent.email,
        emailVerified: true,
        country: null,
        locale: "ar",
        timeZone: null,
        passwordChangedAt: null,
        notifications: SWITCHES,
      });
    });

    it("shows the defaults for an account from before these settings", async () => {
      const parent = await registerParent();
      await User.collection.updateOne(
        { email: parent.email },
        { $unset: { preferences: "", passwordChangedAt: "" } },
      );
      const account = await accountOf(parent);
      assert.deepEqual(account.notifications, SWITCHES);
      assert.equal(account.passwordChangedAt, null);
    });

    it("saves only the fields sent", async () => {
      const parent = await registerParent();
      const first = await save({ name: " Lina ", country: "jo", locale: "en" }, parent);
      assert.equal(first.status, 200);
      assert.equal(first.json.account.name, "Lina");
      assert.equal(first.json.account.country, "JO");
      assert.equal(first.json.account.locale, "en");

      const second = await save({ name: "Huda" }, parent);
      assert.deepEqual(second.json.account, { ...first.json.account, name: "Huda" });
      const third = await save({ locale: "ar" }, parent);
      assert.deepEqual(third.json.account, { ...second.json.account, locale: "ar" });
      assert.deepEqual(await accountOf(parent), third.json.account);
    });

    it("saves the time zone by its name, and keeps the rest", async () => {
      const parent = await registerParent();
      const first = (await save({ locale: "en", timeZone: "Europe/London" }, parent)).json.account;
      assert.deepEqual([first.locale, first.timeZone], ["en", "Europe/London"]);
      for (const timeZone of ["America/Argentina/Buenos_Aires", "UTC"]) {
        const res = await save({ timeZone }, parent);
        assert.deepEqual(res.json.account, { ...first, timeZone });
      }
      const bad = [
        "",
        "Amman",
        "+03:00",
        "GMT+3",
        "Asia/Nowhere",
        " Asia/Amman",
        null,
        3,
        { $ne: 1 },
      ];
      for (const timeZone of [...bad, `Asia/${"x".repeat(80)}`]) {
        assert.equal((await save({ timeZone }, parent)).status, 400, JSON.stringify(timeZone));
      }
      assert.equal((await accountOf(parent)).timeZone, "UTC");
    });

    it("saves the user and the family together, or neither", async (t) => {
      const parent = await registerParent();
      const before = await accountOf(parent);
      t.mock.method(Family, "updateOne", () => {
        throw new Error("the family could not be saved");
      });
      t.mock.method(console, "error", () => {});
      assert.equal((await save({ name: "Lina", locale: "en" }, parent)).status, 500);
      t.mock.restoreAll();
      assert.deepEqual(await accountOf(parent), before);
    });

    it("refuses bad values, an empty change, and the fields that cannot change here", async () => {
      const parent = await registerParent();
      const before = await accountOf(parent);
      for (const body of [
        {},
        { name: " " },
        { name: "x".repeat(81) },
        { name: { $ne: "" } },
        { country: "Jordan" },
        { locale: "fr" },
        { email: "new@test.com" },
        { joinedAt: "2020-01-01" },
        { name: "Lina", role: "platform_admin" },
      ]) {
        assert.equal((await save(body, parent)).status, 400, JSON.stringify(body));
      }
      assert.deepEqual(await accountOf(parent), before);
    });
  });

  describe("the notification switches", () => {
    it("changes only the switches sent", async () => {
      const parent = await registerParent();
      const first = await change({ weeklyReport: false }, parent);
      assert.equal(first.status, 200);
      assert.deepEqual(first.json.account.notifications, { ...SWITCHES, weeklyReport: false });

      const second = await change({ dailyReminder: false, teacherNotes: false }, parent);
      assert.deepEqual(second.json.account.notifications, {
        dailyReminder: false,
        weeklyReport: false,
        teacherNotes: false,
        productNews: false,
      });
      const third = await change({ weeklyReport: true }, parent);
      assert.equal(third.json.account.notifications.weeklyReport, true);
      assert.equal(third.json.account.notifications.dailyReminder, false);
    });

    it("keeps when the parent agreed to product news, and forgets it when turned off", async () => {
      const parent = await registerParent();
      assert.equal(await consentOf(parent), null);

      const on = await change({ productNews: true, weeklyReport: false }, parent);
      assert.deepEqual(on.json.account.notifications, {
        ...SWITCHES,
        productNews: true,
        weeklyReport: false,
      });
      const agreedAt = await consentOf(parent);
      assert.ok(agreedAt instanceof Date);

      // Sending "on" again, or another switch, keeps the date they really agreed
      await change({ productNews: true }, parent);
      await change({ teacherNotes: false }, parent);
      assert.deepEqual(await consentOf(parent), agreedAt);

      const off = await change({ productNews: false }, parent);
      assert.equal(off.json.account.notifications.productNews, false);
      assert.equal(await consentOf(parent), null);
    });

    it("refuses anything but true and false, unknown switches and an empty change", async () => {
      const parent = await registerParent();
      for (const body of [
        {},
        { weeklyReport: "no" },
        { weeklyReport: null },
        { productNews: 1 },
        { lessonCancelled: false },
        { productNewsConsentAt: "2020-01-01" },
      ]) {
        assert.equal((await change(body, parent)).status, 400, JSON.stringify(body));
      }
      assert.deepEqual((await accountOf(parent)).notifications, SWITCHES);
    });
  });

  it("never touches another family", async () => {
    const parent = await registerParent();
    const other = await registerParent();
    const before = await accountOf(other);
    await save({ name: "Lina", country: "JO", locale: "en" }, parent);
    await change({ weeklyReport: false, productNews: true }, parent);
    assert.deepEqual(await accountOf(other), before);
  });

  it("is for parents only", async () => {
    const teacher = await makeStaff("teacher");
    assert.equal((await read(teacher)).status, 403);
    assert.equal((await save({ name: "Lina" }, teacher)).status, 403);
    assert.equal((await change({ weeklyReport: false }, teacher)).status, 403);
    assert.equal((await api("/families/me")).status, 401);
  });
});
