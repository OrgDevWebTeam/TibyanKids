import { describe, expect, it } from "vitest";
import ar from "@/shared/i18n/dictionaries/ar.json";
import en from "@/shared/i18n/dictionaries/en.json";
import type { AuditEvent } from "@/features/admin/api/admin-api";
import type { Dictionary } from "@/shared/i18n/locale-data";
import { planChange, planWords } from "./audit-change";

const event = (action: string, meta: AuditEvent["meta"]) =>
  ({ _id: "a", action, result: "success", createdAt: "", meta }) as AuditEvent;

describe("what changed in a plan", () => {
  it("says the codes of the log in words, in both languages", () => {
    const text = "family_plus, yearly, active, +2 months";
    expect(planWords(text, en)).toBe("Family+ · Yearly · Active · 2 more months free");
    expect(planWords(text, ar as Dictionary)).not.toMatch(/[a-z]/);
    expect(planWords("ends 2027-01-31", en)).toBe("Ends 2027-01-31");
    expect(planWords("ramadan plan, monthly", en)).toBe("ramadan plan · Monthly");
  });

  it("gives before and after, and the coupon", () => {
    expect(
      planChange(
        event("subscription.cancelled", { oldValue: "family, monthly, active", newValue: "free" }),
        en,
      ),
    ).toEqual({ about: "", from: "Family · Monthly · Active", to: "Free" });
    expect(
      planChange(
        event("coupon.used", {
          field: "EID20",
          newValue: "20% off, -3.80 USD, family, monthly",
        }),
        en,
      ),
    ).toEqual({ about: "EID20", from: "", to: "20% off · -3.80 USD · Family · Monthly" });
    expect(planChange(event("settings.updated", { newValue: "1" }), en)).toBeNull();
  });
});
