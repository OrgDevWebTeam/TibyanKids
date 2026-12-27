import { describe, expect, it } from "vitest";
import ar from "@/shared/i18n/dictionaries/ar.json";
import en from "@/shared/i18n/dictionaries/en.json";
import { aboutAction, auditActions } from "./audit-catalog";

describe("the audit catalog", () => {
  it("has every action once, with a name in both languages", () => {
    const actions = auditActions();
    expect(new Set(actions).size).toBe(actions.length);
    for (const { admin } of [en, ar])
      expect(Object.keys(admin.audit.actions).sort()).toEqual([...actions].sort());
  });

  it("narrows by area and risk", () => {
    expect(auditActions({ risk: "high" })).toContain("role.changed");
    expect(auditActions({ risk: "high" })).not.toContain("account.signed_in");
    expect(auditActions({ category: "consent", risk: "medium" })).toEqual(["consent.withdrawn"]);
    expect(aboutAction("payment.refunded")).toEqual({ category: "payments", risk: "high" });
    expect(aboutAction("something.new")).toBeNull();
  });
});
