import { describe, expect, it } from "vitest";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import { formatDiscount, formatMoney } from "./money";
import {
  customPrice,
  longDay,
  losses,
  planFeatures,
  planFromSearch,
  planLabel,
  planToSearch,
  includedIn,
  isRecommended,
} from "./plans";
import { type Plan } from "./subscription-api";

const plan = (changes: Partial<Plan>): Plan => ({
  key: "family",
  cycle: "monthly",
  monthlyCents: 1900,
  priceCents: 1900,
  children: 5,
  tracks: 4,
  trackList: [],
  sessions: 4,
  perChild: true,
  teacherReview: false,
  ...changes,
});
const family = plan({});
const starter = plan({ key: "starter", children: 1, tracks: 2, sessions: 2, perChild: false });
const familyPlus = plan({ key: "family_plus", sessions: 8, teacherReview: true });

describe("customPrice", () => {
  it("matches the design's example", () => {
    const rates = { trackCents: 400, sessionCents: 300, maxChildren: 5, maxSessions: 40 };
    const choice = { tracks: 3, children: 2, sessions: 6, discount: 15, months: 6 };
    expect(customPrice(rates, choice)).toEqual({
      tracksCost: 2400,
      sessionsCost: 1800,
      subtotal: 4200,
      saved: 630,
      total: 3570,
      billed: 21420,
    });
  });
});

describe("the words of a plan", () => {
  it("says what it gives, as the design writes it", () => {
    expect(planFeatures("en", en.subscription, family)).toEqual([
      "Up to 5 children",
      "All 4 learning tracks",
      "4 live sessions a month per child",
    ]);
    expect(planFeatures("ar", ar.subscription, starter)).toEqual([
      "طفل واحد",
      "مساران تعليميان",
      "جلستان مباشرتان شهريًا",
    ]);
    expect(planLabel(en.subscription, family)).toBe("Family, monthly");
  });

  it("says what a smaller plan takes away, for the children the family has", () => {
    expect(losses("en", en.subscription, family, starter, 2)).toHaveLength(3);
    expect(losses("en", en.subscription, family, starter, 1)).toEqual([
      "2 of your learning tracks",
      "Live sessions change from “4 live sessions a month per child” to “2 live sessions a month”.",
    ]);
    expect(losses("en", en.subscription, familyPlus, family, 2)).toContain("Teacher review");
    expect(losses("en", en.subscription, family, plan({ cycle: "yearly" }), 2)).toEqual([]);
  });
});

describe("a plan in an address", () => {
  it("comes back the same", () => {
    const custom = {
      key: "custom",
      cycle: "six_months",
      tracks: ["quran", "faith"],
      children: 2,
      sessions: 6,
    } as const;
    const search = planToSearch({ ...custom, tracks: [...custom.tracks] });
    expect(planFromSearch(new URLSearchParams(search))).toEqual(custom);
    expect(planFromSearch(new URLSearchParams("key=family&cycle=yearly"))).toEqual({
      key: "family",
      cycle: "yearly",
    });
  });

  it("is ignored when it makes no sense", () => {
    for (const text of [
      "",
      "key=gold&cycle=monthly",
      "key=family&cycle=daily",
      "key=custom&cycle=monthly",
      "key=custom&cycle=monthly&tracks=quran&children=x&sessions=1",
    ]) {
      expect(planFromSearch(new URLSearchParams(text))).toBeUndefined();
    }
  });
});

describe("amounts and days", () => {
  it("puts the dollar sign first in English and last in Arabic", () => {
    expect(formatMoney("en", 2400)).toBe("$24.00");
    expect(formatMoney("en", -630)).toBe("−$6.30");
    expect(formatMoney("en", 900, false)).toBe("$9");
    expect(formatMoney("en", 21420, false)).toBe("$214.20");
    expect(formatMoney("ar", 2400)).toBe("⁦24.00 $⁩");
    expect(formatDiscount("en", 15)).toBe("−15%");
  });

  it("writes a day as the design does", () => {
    expect(longDay("en", "2026-12-18T12:00:00Z")).toBe("18 December 2026");
    expect(longDay("ar", "2026-12-18T12:00:00Z")).toBe("18 ديسمبر 2026");
  });
});

describe("the plan a family has", () => {
  it("names a custom plan's tracks, and leaves out live sessions when there are none", () => {
    const custom = plan({
      key: "custom",
      children: 2,
      tracks: 2,
      trackList: ["quran", "arabic"],
      sessions: 0,
      perChild: false,
    });
    expect(includedIn("en", en.subscription, custom)).toEqual(["2 children", "Quran, Arabic"]);
    expect(includedIn("en", en.subscription, family)).toEqual(
      planFeatures("en", en.subscription, family),
    );
  });

  it("recommends Family, but not to a family that has it or a bigger plan", () => {
    expect(isRecommended(family)).toBe(true);
    expect(isRecommended(starter)).toBe(false);
    expect(isRecommended(family, plan({ key: "starter", monthlyCents: 900 }))).toBe(true);
    expect(isRecommended(family, family)).toBe(false);
    expect(isRecommended(family, plan({ key: "family_plus", monthlyCents: 2900 }))).toBe(false);
  });
});
