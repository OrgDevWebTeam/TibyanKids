import { describe, expect, it } from "vitest";
import {
  changedKeys,
  needsPassword,
  problemsIn,
  settingChanges,
  type SavedSettings,
} from "./settings";

const setting = (value: string | number | boolean | null, risk = false) => ({
  value,
  risk,
  state: "active" as const,
});
const saved: SavedSettings = {
  version: 3,
  settings: {
    timeZone: setting("UTC"),
    supportEmail: setting("help@school.org"),
    instagramUrl: setting(null),
    youtubeUrl: setting(null),
    facebookUrl: setting(null),
    whatsappNumber: setting(null),
    defaultLanguage: setting("ar"),
    parentConsent: setting(true, true),
    childDataReason: setting(false, true),
    auditRetentionDays: { ...setting(365, true), min: 30, max: 3650 },
    inactiveChildMonths: setting(null, true),
    adminTwoStep: setting(false, true),
    adminIdleMinutes: setting(30, true),
    reauthMinutes: setting(5, true),
    siteAddress: setting("https://tibyan.io", true),
    googleClientId: setting(null, true),
    childSessionMinutes: { ...setting(60), min: 5, max: 1440 },
    trialDays: { ...setting(0, true), min: 0, max: 90 },
    lessonMinutes: { ...setting(45), min: 15, max: 60 },
    reviewSamplePercent: { ...setting(10), min: 0, max: 100 },
    apiRateLimit: { ...setting(2000, true), min: 300, max: 20000 },
    authRateLimit: { ...setting(20, true), min: 10, max: 200 },
    uploadRateLimit: { ...setting(60, true), min: 10, max: 500 },
  },
};

describe("platform settings", () => {
  it("counts only what differs from the saved value", () => {
    const drafts = {
      timeZone: "Asia/Amman",
      childDataReason: true,
      adminIdleMinutes: 30,
      supportEmail: " Help@School.org ",
      auditRetentionDays: "365",
    };
    expect(changedKeys(saved, drafts)).toEqual(["timeZone", "childDataReason"]);
    expect(needsPassword(saved, changedKeys(saved, drafts))).toEqual(["childDataReason"]);
    expect(changedKeys(saved, { ...drafts, timeZone: "UTC", childDataReason: false })).toEqual([]);
  });

  it("finds a wrong email and a wrong number of days", () => {
    for (const email of ["support@childworld", "", "a b@c.org", "@c.org", "a@c..org"])
      expect(problemsIn(saved, { supportEmail: email })).toEqual({ supportEmail: "email" });
    expect(problemsIn(saved, { supportEmail: "support@childworld.app" })).toEqual({});
    for (const days of ["0", "29", "", "-40", "2.5"])
      expect(problemsIn(saved, { auditRetentionDays: days })).toEqual({
        auditRetentionDays: "tooShort",
      });
    for (const days of ["30.5", "3651", "abc", "1e3"])
      expect(problemsIn(saved, { auditRetentionDays: days })).toEqual({
        auditRetentionDays: "days",
      });
    expect(problemsIn(saved, { auditRetentionDays: "30" })).toEqual({});
  });

  it("checks numbers, the site address and Google's client id as the API does", () => {
    for (const trialDays of ["", "91", "-1", "2.5", "x"])
      expect(problemsIn(saved, { trialDays })).toEqual({ trialDays: "range" });
    expect(settingChanges(saved, { trialDays: "7" })).toEqual({ trialDays: { from: 0, to: 7 } });
    expect(changedKeys(saved, { trialDays: "0", siteAddress: "https://tibyan.io/" })).toEqual([]);
    for (const siteAddress of ["", "tibyan.io", "http://tibyan.io", "https://tibyan.io/en"])
      expect(problemsIn(saved, { siteAddress })).toEqual({ siteAddress: "address" });
    expect(problemsIn(saved, { siteAddress: "https://staging.tibyan.io" })).toEqual({});
    expect(problemsIn(saved, { googleClientId: "abc" })).toEqual({ googleClientId: "googleId" });
    expect(problemsIn(saved, { googleClientId: "1-a.apps.googleusercontent.com" })).toEqual({});
    expect(changedKeys(saved, { googleClientId: " " })).toEqual([]);
  });

  it("takes a link only on the account's own site, and a number with its country code", () => {
    const problem = (key: string, value: string) => problemsIn(saved, { [key]: value });
    for (const link of [
      "@tibyan",
      "instagram.com/tibyan",
      "http://instagram.com/tibyan",
      "https://instagram.com/",
      "https://instagram.com.evil.io/tibyan",
      "https://facebook.com/tibyan",
    ])
      expect(problem("instagramUrl", link)).toEqual({ instagramUrl: "account" });
    expect(problem("instagramUrl", " https://www.instagram.com/tibyan.test?hl=ar ")).toEqual({});
    expect(problem("youtubeUrl", "https://youtube.com/@tibyan-test")).toEqual({});
    expect(problem("facebookUrl", "https://m.facebook.com/tibyan.test")).toEqual({});

    for (const number of ["0790000000", "+0790000000", "+1202", "call us"])
      expect(problem("whatsappNumber", number)).toEqual({ whatsappNumber: "phone" });
    for (const number of ["+1 (202) 555-0100", "0012025550100", "\u202a+12025550100\u202c"])
      expect(settingChanges(saved, { whatsappNumber: number })).toEqual({
        whatsappNumber: { from: null, to: "+12025550100" },
      });
  });

  it("takes an account off with an empty field", () => {
    const added = structuredClone(saved);
    added.settings.whatsappNumber.value = "+12025550100";
    added.settings.youtubeUrl.value = "https://youtube.com/@tibyan-test";
    const drafts = { whatsappNumber: "", youtubeUrl: " " };
    expect(problemsIn(added, drafts)).toEqual({});
    expect(settingChanges(added, drafts)).toEqual({
      whatsappNumber: { from: "+12025550100", to: null },
      youtubeUrl: { from: "https://youtube.com/@tibyan-test", to: null },
    });
  });

  it("does not complain about a value that was never set", () => {
    const empty = structuredClone(saved);
    empty.settings.supportEmail.value = null;
    empty.settings.auditRetentionDays.value = null;
    const drafts = { supportEmail: "", auditRetentionDays: " " };
    expect(changedKeys(empty, drafts)).toEqual([]);
    expect(problemsIn(empty, drafts)).toEqual({});
  });

  it("sends each new value with the one it replaces", () => {
    expect(settingChanges(saved, { auditRetentionDays: " 90 ", inactiveChildMonths: 24 })).toEqual({
      auditRetentionDays: { from: 365, to: 90 },
      inactiveChildMonths: { from: null, to: 24 },
    });
  });
});
