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
    defaultLanguage: setting("ar"),
    parentConsent: setting(true, true),
    childDataReason: setting(false, true),
    auditRetentionDays: { ...setting(365, true), min: 30, max: 3650 },
    inactiveChildMonths: setting(null, true),
    adminTwoStep: setting(false, true),
    adminIdleMinutes: setting(30, true),
    reauthMinutes: setting(5, true),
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
