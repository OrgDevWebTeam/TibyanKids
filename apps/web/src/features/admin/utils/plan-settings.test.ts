import { describe, expect, it } from "vitest";
import { cardLines, changesOf, isChanged, lessPercent } from "./plan-settings";
import {
  NO_EDITS,
  emptyItem,
  emptyPlan,
  parsed,
  readDraft,
  toDraft,
  withEdits,
} from "./plan-draft";
import { PLANETS, type PlanSettings } from "./plan-types";

const both = (en: string) => ({ en, ar: en + "-ar" });
const eachPlanet = <T>(value: T) =>
  Object.fromEntries(PLANETS.map((planet) => [planet, value])) as Record<
    (typeof PLANETS)[number],
    T
  >;
const noLimits = {
  children: null,
  oneToOne: null,
  groupSessions: null,
  minutes: eachPlanet(null),
  levelUp: false,
  teacherReview: false,
  placementTest: false,
};
const offer = (key: string) => ({
  key,
  name: both(key),
  tagline: { en: "", ar: "" },
  monthlyCents: 950,
  discount: 0,
  hidden: false,
  items: [
    { label: both("Children"), count: 1, rule: "children" as const },
    { label: both("Review"), count: null, rule: null },
  ],
  limits: { ...noLimits, children: 1 },
});
const saved: PlanSettings = {
  version: 0,
  values: {
    free: { name: both("Free"), tagline: both("Look"), hidden: false, items: [], limits: noLimits },
    plans: [offer("starter"), offer("family")],
    custom: {
      name: both("Custom"),
      childCents: 200,
      planets: {
        quran: { planetCents: 200, minutesCents: 50 },
        arabic: { planetCents: 200, minutesCents: 50 },
        faith: { planetCents: 200, minutesCents: 50 },
        character: { planetCents: 200, minutesCents: 50 },
        story: { planetCents: 200, minutesCents: 50 },
      },
      oneToOneCents: 300,
      groupCents: 150,
      reviewCents: 300,
      levelUpCents: 100,
      maxChildren: 5,
      maxOneToOne: 12,
      maxGroup: 12,
      maxMinutes: 120,
      hidden: false,
    },
    discounts: { six_months: 15, yearly: 25 },
  },
  limits: {
    monthlyCents: [100, 100_000],
    count: [0, 10_000],
    children: [1, 20],
    oneToOne: [0, 100],
    groupSessions: [0, 100],
    minutes: [1, 600],
    customMinutes: [5, 600],
    rateCents: [0, 100_000],
    discount: [0, 90],
    plans: [0, 12],
    items: [0, 12],
    name: [1, 40],
    label: [1, 60],
    tagline: [0, 120],
  },
  kinds: {
    children: both("Children"),
    review: both("Teacher review"),
    level_up: both("Moving up in levels"),
    placement: both("Placement test"),
    one_to_one: both("One-to-one sessions"),
    group_sessions: both("Group sessions"),
    minutes: both("Minutes"),
    ...Object.fromEntries(
      PLANETS.flatMap((planet) => [
        [`minutes_${planet}`, both(`Minutes on ${planet}`)],
        [`unlimited_minutes_${planet}`, both(`Unlimited on ${planet}`)],
      ]),
    ),
    unlimited_one_to_one: both("Unlimited one-to-one"),
    unlimited_group_sessions: both("Unlimited group sessions"),
    unlimited_minutes: both("Unlimited time"),
  },
};
const start = () => toDraft(saved.values);
const read = (draft: ReturnType<typeof start>) => readDraft(draft, saved.limits);

describe("plan settings", () => {
  it("reads dollars as cents, and refuses what is not an amount", () => {
    expect(parsed("monthlyCents", " 9.5 ")).toBe(950);
    expect(parsed("monthlyCents", "19.99")).toBe(1999);
    for (const bad of ["", "-1", "1e3", "9.999", "9,50"])
      expect(parsed("monthlyCents", bad)).toBeUndefined();
    expect(parsed("count", "2.5")).toBeUndefined();
  });

  it("changes nothing when nothing was typed", () => {
    const { values, wrong } = read(start());
    expect(values).toEqual(saved.values);
    expect(wrong).toEqual({});
    expect(isChanged(changesOf(saved.values, values))).toBe(false);
  });

  it("renames, adds and deletes plans and lines", () => {
    const draft = start();
    const [starter] = draft.plans;
    starter!.name = both("Seed");
    starter!.items = [
      { ...starter!.items[0]!, label: both("Students"), count: "30", rule: null },
      { ...emptyItem(), label: both("Books"), count: "" },
    ];
    draft.plans = [starter!, { ...emptyPlan(), name: both("Gold"), price: "40", items: [] }];
    const { values, wrong } = read(draft);
    expect(wrong).toEqual({});
    expect(values.plans[0]!.items).toEqual([
      { label: both("Students"), count: 30, rule: null },
      { label: both("Books"), count: null, rule: null },
    ]);
    const { added, deleted, edited } = changesOf(saved.values, values);
    expect([added[0]!.name.en, added[0]!.monthlyCents]).toEqual(["Gold", 4000]);
    expect(deleted.map(({ key }) => key)).toEqual(["family"]);
    expect(edited.map(({ fields }) => fields)).toEqual([["name", "items"]]);
  });

  it("edits the free plan, which has no price", () => {
    const draft = start();
    draft.free.name = both("Explorer");
    const { values, wrong } = read(draft);
    expect(wrong).toEqual({});
    expect(values.free).toEqual({ ...saved.values.free, name: both("Explorer") });
    expect(changesOf(saved.values, values).edited.map(({ to }) => to.key)).toEqual(["free"]);
    draft.free.name = both("starter");
    expect(read(draft).wrong).toEqual({ "free.name.en": "twice", "starter.name.en": "twice" });
  });

  it("limits what a plan allows, and the lines that follow a limit say it", () => {
    const draft = start();
    Object.assign(draft.plans[0]!.limits, { children: "3", levelUp: true });
    Object.assign(draft.plans[0]!.limits.minutes, { quran: "20", story: "45" });
    const { values, wrong } = read(draft);
    expect(wrong).toEqual({});
    const [starter] = values.plans;
    expect(starter!.limits.children).toBe(3);
    expect(starter!.limits.minutes).toEqual({ ...eachPlanet(null), quran: 20, story: 45 });
    expect(starter!.items[0]!.count).toBe(3);
    const changes = changesOf(saved.values, values);
    expect(changes.edited[0]!.limits).toEqual([
      "children",
      "minutes.quran",
      "minutes.story",
      "levelUp",
    ]);
    expect(isChanged(changes)).toBe(true);
    // null: no limit. Empty is a number that is still to be typed
    draft.plans[0]!.limits.children = null;
    expect(read(draft).values.plans[0]!.items[0]!.count).toBeNull();
    for (const minutes of ["0", ""]) {
      draft.plans[0]!.limits.minutes.faith = minutes;
      expect(read(draft).wrong).toEqual({ "starter.limits.minutes.faith": "number" });
    }
  });

  it("writes the card: a line for each limit, then the admin's own", () => {
    const [starter] = saved.values.plans;
    const lines = (limits: object, items = starter!.items, free = false) =>
      cardLines({ items, limits: { ...noLimits, ...limits } }, saved.kinds, free).map(
        ({ label, count, kind }) => [label.en, count, kind],
      );
    const books = [{ label: both("Books"), count: 3, rule: null }];
    const all = { children: 2, oneToOne: 2, groupSessions: 4, minutes: eachPlanet(90) };
    expect(
      lines({ ...all, levelUp: true, teacherReview: true, placementTest: true }, books),
    ).toEqual([
      ["Children", 2, "children"],
      ["One-to-one sessions", 2, "one_to_one"],
      ["Group sessions", 4, "group_sessions"],
      ["Minutes", 90, "minutes"],
      ["Moving up in levels", null, "level_up"],
      ["Teacher review", null, "review"],
      ["Placement test", null, "placement"],
      ["Books", 3, null],
    ]);
    // No limit is said, none at all is not
    const students = [{ label: both("Students"), count: 3, rule: "children" as const }];
    expect(lines({ children: 3, groupSessions: 0 }, students)).toEqual([
      ["Students", 3, null],
      ["Unlimited one-to-one", null, "unlimited_one_to_one"],
      ["Unlimited time", null, "unlimited_minutes"],
    ]);
    expect(lines({}, students)[0]).toEqual(["Students: unlimited", null, null]);
    // A planet with its own time: a line for each
    const own = { ...eachPlanet(20), quran: 45, story: null };
    expect(lines({ children: 0, oneToOne: 0, groupSessions: 0, minutes: own }, [])).toEqual([
      ["Minutes on quran", 45, "minutes_quran"],
      ["Minutes on arabic", 20, "minutes_arabic"],
      ["Minutes on faith", 20, "minutes_faith"],
      ["Minutes on character", 20, "minutes_character"],
      ["Unlimited on story", null, "unlimited_minutes_story"],
    ]);
    // The free card only says it about the time
    expect(lines({}, [], true)).toEqual([["Unlimited time", null, "unlimited_minutes"]]);
  });

  it("reads a discount", () => {
    const draft = start();
    draft.plans[0]!.discount = "20";
    const { values, wrong } = read(draft);
    expect(wrong).toEqual({});
    expect(changesOf(saved.values, values).edited[0]!.fields).toEqual(["discount"]);
    expect(lessPercent(1999, 15)).toBe(1699);
  });

  it("prices each thing of the custom plan by itself", () => {
    const draft = start();
    Object.assign(draft.custom.rates, { "quran.planetCents": "4.5", maxGroup: "8" });
    const { values, wrong } = read(draft);
    expect(wrong).toEqual({});
    expect(values.custom).toEqual({
      ...saved.values.custom,
      planets: { ...saved.values.custom.planets, quran: { planetCents: 450, minutesCents: 50 } },
      maxGroup: 8,
    });
    expect(changesOf(saved.values, values).rates).toEqual(["quran.planetCents", "maxGroup"]);
    draft.custom.rates["story.minutesCents"] = "";
    expect(read(draft).wrong).toEqual({ "story.minutesCents": "number" });
  });

  it("saves what was typed on all the cards together, also the plans that go", () => {
    const [starter] = start().plans;
    const added = { ...emptyPlan(), name: both("Gold"), price: "40" };
    const edits = {
      plans: { starter: { ...starter!, price: "11" }, [added.id]: added },
      deleted: ["family"],
      discounts: { six_months: "15", yearly: "30" },
    };
    const { values, wrong } = read(withEdits(saved.values, edits));
    expect(wrong).toEqual({});
    expect(values.plans.map(({ name, monthlyCents }) => [name.en, monthlyCents])).toEqual([
      ["starter", 1100],
      ["Gold", 4000],
    ]);
    expect(values.discounts.yearly).toBe(30);
    expect(read(withEdits(saved.values, NO_EDITS)).values).toEqual(saved.values);
  });

  it("says which fields are wrong", () => {
    const draft = start();
    draft.plans[0]!.price = "0.5";
    draft.plans[0]!.items[0]!.label = { en: "Kids", ar: " " };
    draft.plans[0]!.items[1]!.label = both("kids");
    draft.plans[1]!.name = both("Starter");
    draft.discounts.yearly = "95";
    expect(read(draft).wrong).toEqual({
      "starter.price": "number",
      "starter-0.label.ar": "text",
      "starter-0.label.en": "twice",
      "starter-1.label.en": "twice",
      "starter.name.en": "twice",
      "family.name.en": "twice",
      yearly: "number",
    });
  });

  it("knows when nothing would be sold", () => {
    const draft = start();
    draft.custom.hidden = true;
    expect(read(draft).noneSold).toBe(false);
    expect(read({ ...draft, plans: [] }).noneSold).toBe(true);
  });
});
