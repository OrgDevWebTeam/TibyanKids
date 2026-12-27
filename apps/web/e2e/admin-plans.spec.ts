import { expect, test, type Page } from "./test";
import { openSignedIn } from "./admin-session";

// Changing a parent's plan, and what the plans cost, with a mocked API. The rules are tested in
// apps/api/tests/features/admin/admin-change-plan.test.js.
const ID = "b".repeat(24);
const both = (en: string) => ({ en, ar: en + " ع" });
const PLANETS = {
  quran: "Quran",
  arabic: "Arabic",
  faith: "Faith",
  character: "Manners",
  story: "Story",
};
const eachPlanet = <T>(value: T) =>
  Object.fromEntries(Object.keys(PLANETS).map((planet) => [planet, value]));
const noLimits = {
  children: null,
  oneToOne: null,
  groupSessions: null,
  minutes: eachPlanet(null),
  levelUp: false,
  teacherReview: true,
  placementTest: false,
};
const offer = (key: string, name: string, monthlyCents: number) => ({
  key,
  name: both(name),
  tagline: both(name + " plan"),
  monthlyCents,
  discount: 0,
  hidden: false,
  items: [],
  limits: { ...noLimits, children: 1, oneToOne: 2 },
});
const SETTINGS = {
  version: 3,
  values: {
    free: {
      name: both("Free"),
      tagline: both("Look around"),
      hidden: false,
      items: [{ label: both("Progress saved"), count: null, rule: null }],
      limits: noLimits,
    },
    plans: [
      offer("starter", "Starter", 900),
      offer("family", "Family", 1900),
      offer("plan_0a1b2c3d", "Gold", 2900),
    ],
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
    monthlyCents: [100, 100000],
    count: [0, 10000],
    children: [1, 20],
    oneToOne: [0, 100],
    groupSessions: [0, 100],
    minutes: [1, 600],
    customMinutes: [5, 600],
    rateCents: [0, 100000],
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
      Object.entries(PLANETS).flatMap(([planet, name]) => [
        [`minutes_${planet}`, both(`Minutes a day on ${name}`)],
        [`unlimited_minutes_${planet}`, both(`Unlimited time on ${name}`)],
      ]),
    ),
    unlimited_children: both("Unlimited children"),
    unlimited_one_to_one: both("Unlimited one-to-one sessions"),
    unlimited_group_sessions: both("Unlimited group sessions"),
    unlimited_minutes: both("Unlimited time on each planet"),
  },
};
const LIST = {
  totals: {
    accounts: 1,
    onPlan: 0,
    types: { free: 1, starter: 0, family: 0, plan_0a1b2c3d: 0, custom: 0 },
  },
  names: { plan_0a1b2c3d: both("Gold") },
  items: [
    {
      id: ID,
      name: "Lina Odeh",
      type: "free",
      state: null,
      paymentStartedAt: null,
      pays: { amount: 0, currency: "USD", cycle: null },
      method: null,
      payer: null,
      receipt: null,
    },
  ],
  total: 1,
  pages: 1,
  timeZone: "Asia/Amman",
};
const NONE = {
  type: "free",
  state: null,
  plan: null,
  periodEnd: null,
  openTime: false,
  canCancel: false,
  seen: "none",
};
const ACTIVE = {
  type: "starter",
  state: "active",
  plan: { key: "starter", cycle: "monthly", children: 1, sessions: 2, trackList: [] },
  periodEnd: "2027-01-18T12:00:00.000Z",
  openTime: true,
  canCancel: true,
  seen: "active/starter",
};

async function open(page: Page, at: string, parent: object = NONE, locale = "en") {
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1/admin", "");
    if (request.method() === "POST")
      sent.push({ path, body: request.postDataJSON() as Record<string, unknown> });
    const answers: Record<string, object> = {
      "/subscriptions/search": LIST,
      "/plans": SETTINGS,
      ["/subscriptions/" + ID]: parent,
      ["/subscriptions/" + ID + "/preview"]: {
        periodEnd: "2027-03-23T12:00:00.000Z",
        nextPaymentAt: null,
        nextPaymentCents: null,
      },
      ["/subscriptions/" + ID + "/plan"]: { auditId: "c".repeat(24) },
      ["/subscriptions/" + ID + "/cancel"]: { auditId: "c".repeat(24) },
      "/reauthentication": { confirmationId: "one-time", remainingMs: 60000 },
    };
    const json = answers[path];
    await route.fulfill(json ? { json } : { status: 503, json: {} });
  });
  await openSignedIn(page, `/${locale}/admin/${at}`, "admin", "platform_admin");
  return sent;
}
const last = (sent: { path: string; body: unknown }[], end: string) =>
  sent.filter(({ path }) => path.endsWith(end)).at(-1)?.body;

test("gives a plan to a parent who never paid, after the password", async ({ page }) => {
  const sent = await open(page, "subscriptions");
  await page.getByRole("button", { name: "Manage: Lina Odeh" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("No plan now")).toBeVisible();
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await dialog.getByRole("combobox", { name: "Plan", exact: true }).selectOption("family");
  await dialog.getByLabel(/^Free months to add/).fill("3");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByText("Change to Family · Monthly")).toBeVisible();
  await expect(dialog.getByText(/free until 23 March 2027, then it ends/)).toBeVisible();
  await dialog.getByLabel("Your password").fill("secret");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await expect(dialog.getByText("The parent’s plan was updated.")).toBeVisible();
  expect(last(sent, "/plan")).toEqual({
    plan: { key: "family", cycle: "monthly" },
    months: 3,
    seen: "none",
    password: "secret",
    confirmationId: "one-time",
  });
  const before = sent.filter(({ path }) => path.endsWith("/search")).length;
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect
    .poll(() => sent.filter(({ path }) => path.endsWith("/search")).length)
    .toBeGreaterThan(before);
});

test("builds a custom plan, and cancels now or later", async ({ page }) => {
  const sent = await open(page, "subscriptions", ACTIVE);
  const manage = page.getByRole("button", { name: "Manage: Lina Odeh" });
  const dialog = page.getByRole("dialog");
  await manage.click();
  await dialog.getByRole("combobox", { name: "Plan", exact: true }).selectOption("custom");
  await dialog.getByLabel("Billing cycle").selectOption("six_months");
  await dialog.getByRole("button", { name: "Continue" }).click();
  // Nothing is picked yet
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByLabel("Faith").fill("30");
  await dialog.getByLabel("Story").fill("15");
  await dialog.getByLabel("Children").fill("2");
  await dialog.getByLabel("Group sessions").fill("4");
  await dialog.getByLabel("Moving up in levels").check();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByText("Change to Custom · Every 6 months")).toBeVisible();
  expect(last(sent, "/preview")).toEqual({
    plan: {
      key: "custom",
      cycle: "six_months",
      children: 2,
      planets: { faith: 30, story: 15 },
      oneToOne: 0,
      groupSessions: 4,
      teacherReview: false,
      levelUp: true,
    },
    months: 0,
    seen: "active/starter",
  });
  await dialog.getByRole("button", { name: "Cancel" }).click();

  for (const [name, when] of [
    ["Cancel at the end of the open time", "period_end"],
    ["Cancel right now", "now"],
  ] as const) {
    await manage.click();
    await dialog.getByRole("radio", { name }).check();
    await dialog.getByRole("button", { name: "Continue" }).click();
    await dialog.getByLabel("Your password").fill("secret");
    await dialog.getByRole("button", { name: "Confirm and apply" }).click();
    await dialog.getByRole("button", { name: "Done" }).click();
    expect(last(sent, "/cancel")).toMatchObject({ when, seen: "active/starter" });
  }
});

const plans = (page: Page) => page.getByRole("list", { name: "Plans", exact: true });
const cardOf = (page: Page, name: string) =>
  plans(page).getByRole("listitem", { name, exact: true });
const bar = (page: Page) => page.getByRole("region", { name: "You have unsaved changes" });
const save = (page: Page) => page.getByRole("button", { name: "Save changes", exact: true });
async function confirmChange(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Your password").fill("secret");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
}
type Saved = { version: number; values: typeof SETTINGS.values };
const sentPlans = (sent: { path: string; body: unknown }[]) => last(sent, "/plans") as Saved;

test("changes the numbers on the card itself, and the preview says them", async ({ page }) => {
  const sent = await open(page, "subscriptions");
  await expect(page.getByRole("combobox", { name: "Type" })).toContainText("Gold");
  await page.getByRole("link", { name: "Edit plans and prices" }).click();
  const card = cardOf(page, "Starter");
  await expect(card.getByLabel("Price a month ($)")).toHaveValue("9");
  await expect(page.getByText(/learning track/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Save changes/ })).toHaveCount(0);

  await card.getByRole("button", { name: "More: Children, up to" }).click();
  const group = "Group sessions a month, for each child";
  await expect(card.getByRole("button", { name: "Unlimited: " + group })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await card.getByLabel(group, { exact: true }).fill("4");
  const minutes = card.getByLabel("Minutes a day on Quran", { exact: true });
  await minutes.fill("0");
  await expect(card.getByText("Enter a number from 1 to 600")).toBeVisible();
  await save(page).click();
  await expect(bar(page).getByRole("alert")).toBeVisible();
  await expect(minutes).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await minutes.fill("90");
  await card.getByLabel("Minutes a day on Story", { exact: true }).fill("20");
  await card.getByRole("switch", { name: "A teacher reviews the recordings" }).uncheck();
  await card.getByRole("switch", { name: "Placement test" }).check();
  await card.getByRole("switch", { name: "Moving up in levels" }).check();

  await page.getByRole("button", { name: "How parents see it" }).click();
  const seen = plans(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Starter", exact: true }) });
  for (const line of [
    "Up to 2 children",
    "Up to 2 one-to-one sessions a month for each child",
    "Up to 4 group sessions a month for each child",
    "90 minutes a day on Quran",
    "Unlimited time on Arabic",
    "20 minutes a day on Story",
    "Moving up in levels",
  ])
    await expect(seen.getByText(line, { exact: true })).toBeVisible();
  await expect(seen.getByText("Teacher review")).toHaveCount(0);
  await expect(seen.getByText("Placement test")).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Edit", exact: true }).click();

  await save(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Starter: Children, up to 1 → 2")).toBeVisible();
  await expect(dialog.getByText("Starter: Minutes a day on Quran no limit → 90")).toBeVisible();
  await confirmChange(page);
  await expect(page.getByRole("status").getByText("The plans were saved.")).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  const { version, values } = sentPlans(sent);
  expect(version).toBe(3);
  expect(values.plans[0]!.limits).toEqual({
    children: 2,
    oneToOne: 2,
    groupSessions: 4,
    minutes: { ...eachPlanet(null), quran: 90, story: 20 },
    levelUp: true,
    teacherReview: false,
    placementTest: true,
  });
  expect(values.plans[1]).toEqual(SETTINGS.values.plans[1]);
});

test("makes the time unlimited, and brings the number back", async ({ page }) => {
  await open(page, "subscriptions/plans");
  const card = cardOf(page, "Family");
  const minutes = card.getByLabel("Minutes a day on Faith", { exact: true });
  const unlimited = card.getByRole("button", { name: "Unlimited: Minutes a day on Faith" });
  await expect(minutes).toHaveValue("");
  await unlimited.click();
  await expect(minutes).toHaveValue("30");
  await card.getByRole("button", { name: "More: Minutes a day on Faith" }).click();
  await expect(minutes).toHaveValue("35");
  await unlimited.click();
  await expect(minutes).toHaveValue("");
  await expect(save(page)).toHaveCount(0);
  await page.getByRole("button", { name: "How parents see it" }).click();
  await expect(plans(page).getByText("Unlimited time on each planet").first()).toBeVisible();
});

test("saves or undoes everything together, with one password", async ({ page }) => {
  const sent = await open(page, "subscriptions/plans");
  const starter = cardOf(page, "Starter").getByLabel("Price a month ($)");
  const card = cardOf(page, "Family");
  await expect(bar(page)).toHaveCount(0);
  await starter.fill("12.50");
  await card.getByLabel("Discount on every payment (%)", { exact: true }).fill("20");
  await expect(card.getByText("Parents pay $15.20 a month")).toBeVisible();
  await page.getByRole("button", { name: "Delete: Gold" }).click();
  await expect(cardOf(page, "Gold")).toHaveCount(0);
  const custom = page.getByRole("region", { name: "Custom" });
  await custom.getByLabel("Quran: The planet, a month ($)", { exact: true }).fill("4");
  await custom.getByLabel("Most group sessions a month", { exact: true }).fill("8");
  await page.getByLabel("Paid yearly (%)", { exact: true }).fill("30");

  // One Save on the whole page, and Undo asks first
  await expect(save(page)).toHaveCount(1);
  await bar(page).getByRole("button", { name: "Undo all" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Keep editing" }).last().click();
  await expect(starter).toHaveValue("12.50");
  await save(page).click();
  const dialog = page.getByRole("dialog");
  for (const line of [
    "Starter: Price a month ($) $9 → $12.50",
    "Custom: Quran: The planet, a month ($) $2 → $4",
  ])
    await expect(dialog.getByText(line)).toBeVisible();
  await expect(dialog.getByText(/^Deleted plan: Gold/)).toBeVisible();
  await confirmChange(page);
  const { values } = sentPlans(sent);
  expect(
    values.plans.map(({ key, monthlyCents, discount }) => [key, monthlyCents, discount]),
  ).toEqual([
    ["starter", 1250, 0],
    ["family", 1900, 20],
  ]);
  expect(values.custom.planets.quran).toEqual({ planetCents: 400, minutesCents: 50 });
  expect(values.custom.maxGroup).toBe(8);
  expect(values.discounts.yearly).toBe(30);
  await expect(bar(page)).toHaveCount(0);

  await starter.fill("50");
  await bar(page).getByRole("button", { name: "Undo all" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Undo all" }).click();
  await expect(starter).toHaveValue("9");
  await expect(bar(page)).toHaveCount(0);
});

test("writes the words in both languages, also other words for a limit", async ({ page }) => {
  const sent = await open(page, "subscriptions/plans");
  await page.getByRole("button", { name: "Add a plan" }).click();
  let card = cardOf(page, "New plan");
  await expect(card.getByLabel("Name (English)")).toBeFocused();
  await card.getByLabel("Name (English)").fill("Mini");
  card = cardOf(page, "Mini");
  await card.getByLabel("Price a month ($)").fill("5");
  await card.getByLabel("Text on the card: Children, up to (English)").fill("Students");
  await card.getByRole("button", { name: "Add a line" }).click();
  await card.getByLabel("Text (English)").fill("Printed books");
  await card.getByLabel("Number (optional)").fill("3");
  // Only the Arabic is missing: the page goes to it
  await save(page).click();
  await expect(card.getByText("Write this too.")).toHaveCount(3);
  await card.getByLabel("Name (Arabic)").fill("الصغيرة");
  await card.getByLabel("Text on the card: Children, up to (Arabic)").fill("الطلاب");
  await card.getByLabel("Text (Arabic)").fill("كتب مطبوعة");
  await save(page).click();
  await expect(
    page.getByRole("dialog").getByText(/^New plan: Mini \/ الصغيرة · \$5/),
  ).toBeVisible();
  await confirmChange(page);
  const { values } = sentPlans(sent);
  expect(values.plans.map(({ key }) => key)).toEqual(["starter", "family", "plan_0a1b2c3d", null]);
  expect(values.plans[3]!.items).toEqual([
    { label: { en: "Students", ar: "الطلاب" }, count: 1, rule: "children" },
    { label: { en: "Printed books", ar: "كتب مطبوعة" }, count: 3, rule: null },
  ]);
});

test("changes the free plan, which has no price", async ({ page }) => {
  const sent = await open(page, "subscriptions/plans");
  const free = cardOf(page, "Free");
  await expect(free.getByText(/always costs \$0/)).toBeVisible();
  await expect(free.getByLabel("Price a month ($)")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete: Free" })).toHaveCount(0);
  await free.getByLabel("Name (English)").fill("Explorer");
  await save(page).click();
  await expect(page.getByRole("dialog").getByText(/^Explorer: Name Free/)).toBeVisible();
  await confirmChange(page);
  expect(sentPlans(sent).values.free.name.en).toBe("Explorer");
});

test("asks before leaving unsaved prices, and fits a phone in Arabic", async ({ page }) => {
  await open(page, "subscriptions/plans", NONE, "ar");
  await page.setViewportSize({ width: 375, height: 800 });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const price = page.getByLabel("السعر الشهري ($)").first();
  await price.fill("11");
  expect(await fits()).toBe(true);
  const back = page.getByRole("main").getByRole("link", { name: "الاشتراكات" });
  await back.click();
  await page.getByRole("button", { name: "متابعة التعديل" }).last().click();
  await expect(price).toHaveValue("11");
  await back.click();
  await page.getByRole("button", { name: "مغادرة" }).click();
  await expect(page).toHaveURL(/admin\/subscriptions$/);
});
