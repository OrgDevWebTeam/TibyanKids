import { describe, expect, it } from "vitest";
import ar from "@/shared/i18n/dictionaries/ar.json";
import en from "@/shared/i18n/dictionaries/en.json";
import { formatDiscount, formatMoney } from "./money";
import {
  bestSaving,
  choiceOf,
  customFrom,
  customPrice,
  longDay,
  losses,
  planFeatures,
  planFromSearch,
  planLabel,
  planToSearch,
  includedIn,
  isRecommended,
  picksOf,
  upgradeSaving,
} from "./plans";
import {
  type CustomRates,
  type Picked,
  type Plan,
  type PlanItem,
  type Subscription,
} from "@/shared/api/subscription-api";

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

const RATE = { planetCents: 200, minutesCents: 50 };
const rates: CustomRates = {
  childCents: 200,
  planets: {
    quran: { planetCents: 400, minutesCents: 100 },
    arabic: RATE,
    faith: RATE,
    character: RATE,
    story: RATE,
  },
  oneToOneCents: 300,
  groupCents: 150,
  reviewCents: 300,
  levelUpCents: 100,
  maxChildren: 5,
  maxOneToOne: 12,
  maxGroup: 12,
  maxMinutes: 120,
};
const picked: Picked = {
  planets: { quran: 30, faith: 15 },
  oneToOne: 2,
  groupSessions: 4,
  teacherReview: true,
  levelUp: false,
};

describe("customPrice", () => {
  it("adds up every thing by itself, for each child", () => {
    // The same sum as apps/api/tests/features/billing/quote.test.js
    const price = customPrice(rates, picked, { children: 2, discount: 15, months: 6 });
    expect(price).toEqual({
      planets: [
        { planet: "quran", minutes: 30, cents: 1000 },
        { planet: "faith", minutes: 15, cents: 350 },
      ],
      oneToOne: 600,
      groupSessions: 600,
      teacherReview: 300,
      levelUp: 0,
      oneChild: 3050,
      subtotal: 6100,
      saved: 915,
      total: 5185,
      billed: 31110,
    });
    expect(customFrom(rates)).toBe(450);
  });
});

describe("the words of a plan", () => {
  it("says what it gives, as the design writes it", () => {
    expect(planFeatures("en", en.subscription, family)).toEqual([
      "Up to 5 children",
      "4 one-to-one sessions a month per child",
    ]);
    expect(planFeatures("ar", ar.subscription, starter)).toEqual([
      "طفل واحد",
      "جلستان فرديتان شهريًا",
    ]);
    expect(planLabel("en", en.subscription, family)).toBe("Family, monthly");
  });

  it("says what a smaller plan takes away, for the children the family has", () => {
    expect(losses("en", en.subscription, family, starter, 2)).toHaveLength(2);
    expect(losses("en", en.subscription, family, starter, 1)).toEqual([
      "One-to-one sessions change from “4 one-to-one sessions a month per child” to “2 one-to-one sessions a month”.",
    ]);
    expect(losses("en", en.subscription, familyPlus, family, 2)).toContain("Teacher review");
    expect(losses("en", en.subscription, family, plan({ cycle: "yearly" }), 2)).toEqual([]);
  });
});

describe("a plan as a platform admin wrote it", () => {
  const item = (en: string, count: number | null, kind: PlanItem["kind"] = null): PlanItem => ({
    label: { en, ar: en + "-ar" },
    count,
    kind,
  });
  const gold = plan({
    key: "plan_gold",
    name: { en: "Gold", ar: "الذهبية" },
    items: [
      item("Children", 3, "children"),
      item("Teacher review", null, "review"),
      item("Printed books", 3),
      item("Priority support", null),
    ],
  });

  it("uses its own words for the lines it knows, and theirs for the others", () => {
    expect(planFeatures("en", en.subscription, gold)).toEqual([
      "Up to 3 children",
      "Teacher review",
      "Printed books: 3",
      "Priority support",
    ]);
    expect(planFeatures("ar", ar.subscription, gold)).toContain("Printed books-ar: 3");
    expect(planLabel("ar", ar.subscription, gold)).toContain("الذهبية");
  });

  it("says what a plan's limits are", () => {
    const limits = [
      item("a", 2, "children"),
      item("b", 2, "one_to_one"),
      item("c", 4, "group_sessions"),
      item("d", 90, "minutes"),
    ];
    expect(planFeatures("en", en.subscription, { ...gold, items: limits })).toEqual([
      "Up to 2 children",
      "Up to 2 one-to-one sessions a month for each child",
      "Up to 4 group sessions a month for each child",
      "90 minutes a day on each planet",
    ]);
    expect(planFeatures("ar", ar.subscription, { ...gold, items: limits })).toContain(
      "90 دقيقة يوميًا في كل كوكب",
    );
  });

  it("loses nothing when a limit goes away, and says when one comes", () => {
    const some = plan({ items: [item("m", 90, "minutes")], sessions: 2 });
    const all = plan({
      items: [item("all time", null, "unlimited_minutes")],
      sessions: 0,
      unlimitedSessions: true,
    });
    expect(losses("en", en.subscription, some, all, 1)).toEqual([]);
    expect(losses("en", en.subscription, all, some, 1)).toEqual([
      "all time → 90 minutes a day on each planet",
    ]);
  });

  it("compares the time planet by planet when a plan does not give all of them the same", () => {
    const same = plan({ items: [item("m", 30, "minutes")] });
    const own = plan({
      items: [
        item("q", 45, "minutes_quran"),
        item("a", 10, "minutes_arabic"),
        item("f", 30, "minutes_faith"),
        item("c", null, "unlimited_minutes_character"),
        item("s", 30, "minutes_story"),
      ],
    });
    expect(losses("en", en.subscription, same, own, 1)).toEqual([
      "30 minutes a day on each planet → 10 minutes a day on Arabic",
    ]);
    expect(losses("en", en.subscription, own, same, 1)).toEqual([
      "45 minutes a day on Quran → 30 minutes a day on each planet",
      "c → 30 minutes a day on each planet",
    ]);
    expect(planFeatures("en", en.subscription, own)[0]).toBe("45 minutes a day on Quran");
  });

  it("says which of their lines a smaller plan loses", () => {
    const silver = { ...gold, items: [item("Printed books", 1)] };
    expect(losses("en", en.subscription, gold, silver, 1)).toEqual([
      "Printed books: 3 → Printed books: 1",
      "Priority support",
    ]);
  });
});

describe("a plan in an address", () => {
  it("comes back the same", () => {
    const custom = {
      key: "custom",
      cycle: "six_months",
      children: 2,
      ...picked,
    } as const;
    const search = planToSearch(custom);
    expect(planFromSearch(new URLSearchParams(search))).toEqual(custom);
    expect(planFromSearch(new URLSearchParams("key=family&cycle=yearly"))).toEqual({
      key: "family",
      cycle: "yearly",
    });
    // An old custom plan, paid again
    expect(planFromSearch(new URLSearchParams("key=custom&cycle=monthly"))).toEqual({
      key: "custom",
      cycle: "monthly",
    });
  });

  it("is ignored when it makes no sense", () => {
    expect(planFromSearch(new URLSearchParams("key=plan_0a1b2c3d&cycle=yearly"))).toBeDefined();
    for (const text of [
      "",
      "key=gold&cycle=monthly",
      "key=family&cycle=daily",
      "key=custom&cycle=monthly&children=1&planets=&oneToOne=0&group=0&extras=",
      "key=custom&cycle=monthly&children=1&planets=quran-7&oneToOne=0&group=0&extras=",
      "key=custom&cycle=monthly&children=x&planets=quran-30&oneToOne=0&group=0&extras=",
      "key=custom&cycle=monthly&children=1&planets=quran-x&oneToOne=0&group=0&extras=",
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
    expect(formatMoney("ar", 2400)).toBe("⁦24.00\u00a0$⁩");
    expect(formatDiscount("en", 15)).toBe("−15%");
  });

  it("writes a day as the design does", () => {
    expect(longDay("en", "2026-12-18T12:00:00Z")).toBe("18 December 2026");
    expect(longDay("ar", "2026-12-18T12:00:00Z")).toBe("18 ديسمبر 2026");
  });
});

describe("the plan a family has", () => {
  it("starts a change of a custom plan from what the family picked", () => {
    const mine = plan({ key: "custom", children: 2, picked });
    expect(picksOf(mine)).toEqual(picked);
    expect(choiceOf(mine)).toEqual({ key: "custom", cycle: "monthly", children: 2, ...picked });
    // One from before there were minutes
    const old = plan({ key: "custom", trackList: ["quran", "stories"], sessions: 3 });
    expect(picksOf(old)).toMatchObject({
      planets: { quran: 30, character: 30, story: 30 },
      oneToOne: 3,
    });
    expect(choiceOf(old)).toEqual({ key: "custom", cycle: "monthly" });
    expect(picksOf(undefined).planets).toEqual({});
  });

  it("says what a custom plan has, planet by planet, and what a smaller one loses", () => {
    const line = (kind: PlanItem["kind"], count: number | null): PlanItem => ({
      label: { en: String(kind), ar: String(kind) },
      count,
      kind,
    });
    const mine = plan({
      key: "custom",
      items: [line("minutes_quran", 30), line("minutes_story", 15)],
    });
    expect(includedIn("en", en.subscription, mine)).toEqual([
      "30 minutes a day on Quran",
      "15 minutes a day on Story",
    ]);
    expect(includedIn("ar", ar.subscription, mine)[0]).toBe("30 دقيقة يوميًا في القرآن");
    const less = plan({ key: "custom", items: [line("minutes_quran", 30)] });
    expect(losses("en", en.subscription, mine, less, 1)).toEqual(["15 minutes a day on Story"]);
  });

  it("names an old custom plan's tracks, and leaves out sessions when there are none", () => {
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

describe("bestSaving", () => {
  const year = (monthlyCents: number, yearlyCents: number, fullMonthlyCents?: number) => ({
    monthlyCents,
    yearlyCents,
    ...(fullMonthlyCents === undefined ? {} : { fullMonthlyCents }),
  });

  it("is the most a year saves on any plan", () => {
    expect(bestSaving([year(900, 9720), year(1900, 17100)])).toBe(25);
  });

  it("counts a plan's own discount too, from its full price", () => {
    expect(bestSaving([year(800, 7200, 1000)])).toBe(40);
  });

  it("is nothing without a saving, without plans and for a plan without a price", () => {
    expect(bestSaving([year(900, 10800), year(900, 12000)])).toBe(0);
    expect(bestSaving([])).toBe(0);
    expect(bestSaving([year(0, 0)])).toBe(0);
  });
});

describe("upgradeSaving", () => {
  const sold = [
    { ...starter, monthlyCents: 900, yearlyCents: 8100 },
    { ...family, yearlyCents: 18240 },
  ];
  const having = (current: Plan, changes: Partial<Subscription> = {}): Subscription => ({
    status: "active",
    plan: current,
    pendingPlan: null,
    periodStart: "2026-12-01T00:00:00.000Z",
    periodEnd: "2027-01-01T00:00:00.000Z",
    trial: false,
    pausesAt: null,
    pausedFrom: null,
    resumesAt: null,
    nextPaymentAt: null,
    nextPaymentCents: null,
    ...changes,
  });
  const small = plan({ key: "starter", monthlyCents: 900 });

  it("is what a year saves on the bigger plans only", () => {
    expect(upgradeSaving(sold, having(small))).toBe(20);
  });

  it("is 0 for a family that pays for a year already", () => {
    expect(upgradeSaving(sold, having({ ...small, cycle: "yearly" }))).toBe(0);
  });

  it("compares a custom plan by its price", () => {
    expect(upgradeSaving(sold, having(plan({ key: "custom", monthlyCents: 1500 })))).toBe(20);
    expect(
      upgradeSaving(sold, having(plan({ key: "custom", monthlyCents: 2500 }))),
    ).toBeUndefined();
  });

  it("offers nothing on the biggest plan, also when its own price went up", () => {
    expect(upgradeSaving(sold, having(family))).toBeUndefined();
    expect(upgradeSaving(sold, having(plan({ monthlyCents: 1700 })))).toBeUndefined();
  });

  it("still knows the bigger plan during a sale", () => {
    const [first, big] = sold;
    const onSale = { ...big!, monthlyCents: 760, fullMonthlyCents: 1900, yearlyCents: 7296 };
    expect(upgradeSaving([first!, onSale], having(small))).toBe(68);
    // Bought in a sale: the plan is as big as before
    const cheap = having(plan({ monthlyCents: 760 }));
    expect(upgradeSaving(sold, cheap)).toBeUndefined();
  });

  it("offers nothing without a plan, or while it is about to stop", () => {
    expect(upgradeSaving(sold, null)).toBeUndefined();
    expect(upgradeSaving(sold, having(small, { status: "cancelled" }))).toBeUndefined();
    const pausing = having(small, { pausesAt: "2027-01-01T00:00:00.000Z" });
    expect(upgradeSaving(sold, pausing)).toBeUndefined();
  });
});
