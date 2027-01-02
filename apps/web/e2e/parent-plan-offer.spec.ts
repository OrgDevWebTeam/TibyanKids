import { test, expect, type Page } from "./test";

// A family on the free plan: adding its child opens the dashboard. Above the page and in the top bar is
// a way to a bigger plan, while there is one. Synthetic data: the API answers are mocked.

const LAYLA = "c00000000000000000000001";
const PLANS = "/en/dashboard/subscription/plans";

const FREE = {
  plan: { key: "free", name: { en: "Free", ar: "المجانية" } },
  limits: {
    children: 1,
    oneToOne: 0,
    groupSessions: 0,
    levelUp: false,
    teacherReview: false,
    placementTest: false,
  },
  canBookFor: [] as string[],
  lockedChildren: [] as string[],
};
const PAID = {
  ...FREE,
  plan: { key: "family", name: { en: "Family", ar: "العائلة" } },
  limits: { ...FREE.limits, children: 5 },
};

const planOffer = (key: string, monthlyCents: number, yearlyCents: number) => ({
  key,
  name: { en: key, ar: key },
  items: [],
  monthlyCents,
  yearlyCents,
  children: 5,
  tracks: 5,
  sessions: 4,
  perChild: true,
  teacherReview: true,
});

/** A paid plan as the family has it. */
const paying = (key: string, monthlyCents: number, more: object = {}) => ({
  status: "active",
  plan: {
    ...planOffer(key, monthlyCents, 0),
    cycle: "monthly",
    priceCents: monthlyCents,
    trackList: [],
  },
  pendingPlan: null,
  periodStart: "2026-12-01T00:00:00.000Z",
  periodEnd: "2027-01-01T00:00:00.000Z",
  trial: false,
  pausesAt: null,
  pausedFrom: null,
  resumesAt: null,
  nextPaymentAt: null,
  nextPaymentCents: null,
  ...more,
});

type Family = {
  plan: typeof FREE;
  kids: object[];
  yearly: number;
  subscription: ReturnType<typeof paying> | null;
};

/** Signs a parent in. A child that is added joins the family, as the API does it. */
async function signIn(page: Page, start: Partial<Family> = {}, locale = "en") {
  const family: Family = { plan: FREE, kids: [], yearly: 17100, subscription: null, ...start };
  await page.route("**/api/v1/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });
    if (pathname === "/api/v1/auth/login")
      return ok({
        token: "e2e-parent-token",
        user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
        family: { id: "f00000000000000000000001" },
      });
    if (pathname === "/api/v1/families/me/plan")
      return ok({
        ...family.plan,
        canAddChild: family.kids.length < family.plan.limits.children,
      });
    if (pathname === "/api/v1/families/me/subscription")
      return ok({
        payments: "test",
        cards: null,
        trialDays: 0,
        subscription: family.subscription,
        paymentPending: false,
        methods: [],
        details: null,
      });
    if (pathname === "/api/v1/families/me/subscription/plans")
      return ok({
        free: null,
        plans: [planOffer("starter", 900, 10800), planOffer("family", 1900, family.yearly)],
        custom: { hidden: true },
        cycles: [],
      });
    if (pathname === "/api/v1/children" && route.request().method() === "POST") {
      const child = { ...LAYLA_DETAILS };
      family.kids = [...family.kids, child];
      return route.fulfill({ status: 201, json: { status: "success", child } });
    }
    if (pathname === "/api/v1/children") return ok({ children: family.kids });
    if (pathname.endsWith("/missions")) return ok({ missions: [] });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard`));
  return family;
}

const LAYLA_DETAILS = {
  id: LAYLA,
  name: "Layla",
  gender: "female",
  dateOfBirth: "2019-05-01T00:00:00.000Z",
  ageBand: "6-8",
  status: "active",
  hasPin: false,
};
const WITH_LAYLA = { kids: [LAYLA_DETAILS] };

/** Fills the form from the empty dashboard and sends it. */
async function addLayla(page: Page) {
  await page.getByRole("main").getByRole("link", { name: "Add child" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Layla");
  await page.getByLabel("Date of birth").fill("2019-05-01");
  await page.getByText("Female", { exact: true }).click();
  await page.getByRole("button", { name: "Add child" }).click();
}

test("free: adding the first child opens the dashboard", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("region", { name: "Offer" })).toHaveCount(0);
  await addLayla(page);
  await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${LAYLA}$`));
  await expect(page.getByRole("heading", { name: "Today's priorities" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Offer" })).toBeVisible();
  // The form is behind it: Back does not open it again
  await page.goBack();
  await expect(page).toHaveURL(/\/en\/dashboard(\?|$)/);
});

test("a paid plan: adding the first child opens their profile, to set the PIN", async ({
  page,
}) => {
  await signIn(page, { plan: PAID });
  await addLayla(page);
  await expect(page).toHaveURL(new RegExp(`/en/dashboard/profile\\?child=${LAYLA}$`));
  await expect(page.getByRole("region", { name: "Offer" })).toHaveCount(0);
  await expect(page.getByRole("banner").getByRole("link", { name: /Subscribe/ })).toHaveCount(0);
});

test("free: a full plan's Add child address opens the dashboard", async ({ page }) => {
  await signIn(page, WITH_LAYLA);
  for (const query of ["", `?child=${LAYLA}`]) {
    await page.goto(`/en/dashboard/add-child${query}`);
    await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${LAYLA}$`));
    await expect(page.getByRole("heading", { name: "Today's priorities" })).toBeVisible();
  }
});

test("free: the bar and the button lead to the plans, with the best saving of a year", async ({
  page,
}) => {
  await signIn(page, WITH_LAYLA);
  const bar = page.getByRole("region", { name: "Offer" });
  await expect(bar.getByText("Up to 25% off yearly plans")).toBeVisible();
  await expect(bar.getByText("Open more for your children with a bigger plan.")).toBeVisible();
  await expect(bar.getByRole("link", { name: "See the plans" })).toHaveAttribute("href", PLANS);
  const button = page.getByRole("banner").getByRole("link", { name: "Subscribe Up to 25% off" });
  await expect(button).toHaveAttribute("href", PLANS);
  // The plans themselves need no way to them
  await button.click();
  await expect(page).toHaveURL(new RegExp(PLANS));
  await expect(bar).toHaveCount(0);
  await expect(button).toHaveCount(0);
});

test("free: a press anywhere on the bar opens the plans, but closing it does not", async ({
  page,
}) => {
  await signIn(page, WITH_LAYLA);
  const bar = page.getByRole("region", { name: "Offer" });
  await expect(bar.getByText("Up to 25% off yearly plans")).toBeVisible();
  const { width, height } = (await bar.boundingBox())!;
  expect(height).toBeLessThanOrEqual(44);
  for (const x of [4, width / 3, width / 2, width - 4]) {
    await bar.click({ position: { x, y: height / 2 } });
    // Without a plan the plans are on the subscription page itself: Back only once it is there
    await expect(page).toHaveURL(new RegExp(`/en/dashboard/subscription\\?child=${LAYLA}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Choose a plan" })).toBeVisible();
    await page.goBack();
    await expect(bar).toBeVisible();
  }
  await bar.getByRole("button", { name: "Close the offer" }).click();
  await expect(bar).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${LAYLA}$`));
});

test("free: no saving is promised when a year costs the same", async ({ page }) => {
  await signIn(page, { ...WITH_LAYLA, yearly: 22800 });
  const answered = page.waitForResponse("**/subscription/plans");
  await page.reload();
  await answered;
  await expect(page.getByRole("region", { name: "Offer" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Subscribe" })).toBeVisible();
  await expect(page.getByText(/% off/)).toHaveCount(0);
});

test("subscribed: the bar and the button say Upgrade while there is a bigger plan", async ({
  page,
}) => {
  const paid = { ...WITH_LAYLA, plan: PAID, subscription: paying("starter", 900) };
  const family = await signIn(page, paid);
  const bar = page.getByRole("region", { name: "Offer" });
  await expect(bar.getByText("Up to 25% off yearly plans")).toBeVisible();
  const button = page.getByRole("banner").getByRole("link", { name: "Upgrade Up to 25% off" });
  await expect(button).toHaveAttribute("href", PLANS);
  await expect(page.getByRole("banner").getByRole("link", { name: /Subscribe/ })).toHaveCount(0);
  // On the plans the family takes the biggest one: back on the dashboard nothing is offered
  await button.click();
  await expect(page).toHaveURL(new RegExp(PLANS));
  family.subscription = paying("family", 1900);
  const answered = page.waitForResponse("**/families/me/subscription");
  await page.getByRole("link", { name: "Sessions", exact: true }).click();
  await answered;
  await expect(page.getByRole("heading", { level: 1, name: "Sessions" })).toBeVisible();
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole("banner").getByRole("link", { name: /Upgrade/ })).toHaveCount(0);
});

for (const [name, subscription] of [
  ["on the biggest plan", paying("family", 1900)],
  ["whose plan is about to stop", paying("starter", 900, { status: "cancelled" })],
] as const) {
  test(`subscribed: nothing is offered to a family ${name}`, async ({ page }) => {
    await signIn(page, { ...WITH_LAYLA, plan: PAID, subscription });
    const answered = page.waitForResponse("**/families/me/subscription");
    await page.reload();
    await answered;
    await expect(page.getByRole("heading", { name: "Today's priorities" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Offer" })).toHaveCount(0);
    await expect(page.getByRole("banner").getByRole("link", { name: /Upgrade/ })).toHaveCount(0);
  });
}

test("free: a closed bar stays closed for a week, and the button stays", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-03T10:00:00Z") });
  await signIn(page, WITH_LAYLA);
  const bar = page.getByRole("region", { name: "Offer" });
  const button = page.getByRole("banner").getByRole("link", { name: /^Subscribe/ });
  await bar.getByRole("button", { name: "Close the offer" }).click();
  await expect(bar).toHaveCount(0);
  await page.clock.setFixedTime(new Date("2026-12-10T09:00:00Z"));
  await page.reload();
  await expect(button).toBeVisible();
  await expect(bar).toHaveCount(0);
  await page.clock.setFixedTime(new Date("2026-12-10T11:00:00Z"));
  await page.reload();
  await expect(bar).toBeVisible();
});

for (const locale of ["en", "ar"]) {
  test(`free: the bar fits a phone (${locale})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await signIn(page, WITH_LAYLA, locale);
    const bar = page.getByRole("region", { name: locale === "en" ? "Offer" : "عرض" });
    const saving = bar.getByText(/25|٢٥/).filter({ visible: true });
    await expect(saving).toBeVisible();
    const [link, close] = [bar.getByRole("link"), bar.getByRole("button")];
    // One line, nothing over anything else
    const [words, plans, cross] = [
      (await saving.boundingBox())!,
      (await link.boundingBox())!,
      (await close.boundingBox())!,
    ];
    expect(Math.abs(words.y + words.height / 2 - (plans.y + plans.height / 2))).toBeLessThan(4);
    const inOrder = [words, plans, cross].sort((a, b) => a.x - b.x);
    expect(inOrder[0]!.x + inOrder[0]!.width).toBeLessThanOrEqual(inOrder[1]!.x);
    expect(inOrder[1]!.x + inOrder[1]!.width).toBeLessThanOrEqual(inOrder[2]!.x);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
    // The top bar has no room for the button: the menu has the way to the plans
    await expect(
      page.getByRole("banner").getByRole("link", { name: /Subscribe|اشترك/ }),
    ).toHaveCount(0);
  });
}
