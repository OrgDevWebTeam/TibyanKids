import { expect, type Page, test } from "@playwright/test";

// A plan chosen on the landing page (G01) goes along through sign-up or log in, and its checkout
// opens. Synthetic data: the API answers are mocked, and unanswered calls get a 404.

const EMAIL = "amina@example.test";
const USER = { id: "e2e-parent-0001", role: "parent", name: "Amina", email: EMAIL };
const FAMILY = { id: "f00000000000000000000001" };

const OFFERS = [
  { key: "starter", monthlyCents: 900, yearlyCents: 8100, children: 1, tracks: 2, sessions: 2 },
  { key: "family", monthlyCents: 1900, yearlyCents: 17100, children: 5, tracks: 4, sessions: 4 },
].map((offer) => ({ ...offer, perChild: false, teacherReview: false }));
const RATE = { planetCents: 200, minutesCents: 50 };
const CATALOG = {
  status: "success",
  currency: "USD",
  free: { name: { en: "Free", ar: "المجانية" }, tagline: { en: "", ar: "" }, items: [] },
  plans: OFFERS,
  custom: {
    childCents: 200,
    planets: { quran: RATE, arabic: RATE, faith: RATE, character: RATE, story: RATE },
    oneToOneCents: 300,
    groupCents: 150,
    reviewCents: 300,
    levelUpCents: 100,
    maxChildren: 5,
    maxOneToOne: 12,
    maxGroup: 12,
    maxMinutes: 120,
  },
  cycles: [
    { key: "monthly", months: 1, discount: 0, customOnly: false },
    { key: "yearly", months: 12, discount: 25, customOnly: false },
  ],
};
const YEARLY = {
  ...OFFERS[1],
  cycle: "yearly",
  priceCents: 17100,
  trackList: [],
};
const QUOTE = {
  kind: "start",
  plan: YEARLY,
  todayCents: 17100,
  creditCents: 0,
  unusedDays: 0,
  startsAt: "2026-12-27T12:00:00.000Z",
  nextPaymentAt: "2027-12-27T12:00:00.000Z",
  nextPaymentCents: 17100,
};
const SUBSCRIPTION = {
  status: "active",
  plan: YEARLY,
  pendingPlan: null,
  periodStart: "2026-12-01T12:00:00.000Z",
  periodEnd: "2027-12-01T12:00:00.000Z",
  trial: false,
  pausesAt: null,
  pausedFrom: null,
  resumesAt: null,
  nextPaymentAt: "2027-12-01T12:00:00.000Z",
  nextPaymentCents: 17100,
};

/** The API for one account, new or not. Returns the plans whose price was asked for. */
async function mockApi(page: Page, { role = "parent", subscription = null as unknown } = {}) {
  const quoted: unknown[] = [];
  const user = { ...USER, role };
  const ROOT = "/families/me/subscription";
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    const json = (body: object, status = 200) => route.fulfill({ status, json: body });
    if (path === "/plans" || path === `${ROOT}/plans`) return json(CATALOG);
    if (path === "/auth/register") return json({ status: "success", token: "waiting", user }, 201);
    if (path === "/auth/verify-email-code") return json({ status: "success" });
    if (path === "/auth/login")
      return json({ status: "success", token: "e2e-token", user, family: FAMILY });
    if (path === "/children") return json({ status: "success", children: [] });
    if (path === ROOT)
      return json({
        payments: "live",
        cards: null,
        trialDays: 0,
        subscription,
        paymentPending: false,
        methods: [],
        details: null,
      });
    if (path === `${ROOT}/payments`) return json({ payments: [] });
    if (path === `${ROOT}/quote`) {
      quoted.push(route.request().postDataJSON());
      return json({ quote: QUOTE });
    }
    return json({ message: "None" }, 404);
  });
  return quoted;
}

/** Chooses Family by the year on the landing page. */
async function chooseFamily(page: Page) {
  await page.goto("/en");
  const plans = page.locator("#lp-plans");
  await plans.getByText("Yearly").click();
  await plans.getByRole("link", { name: "Choose Family" }).click();
  await expect(page).toHaveURL(/\/en\/sign-up\?key=family&cycle=yearly$/);
}

async function logIn(page: Page) {
  await page.locator("#login-email").fill(EMAIL);
  await page.locator("#login-password").fill("Password123!");
  await page.locator(".auth-submit").click();
}

const CHECKOUT = /\/en\/dashboard\/subscription\/review\?key=family&cycle=yearly/;
const LATER = { timeout: 15000 };

test("each plan's button takes its plan along, and Free takes none", async ({ page }) => {
  await mockApi(page);
  await page.goto("/ar");
  const button = page.locator("#lp-plans .lp-plan > a");
  await expect(button).toHaveCount(3);
  await expect(button.nth(0)).toHaveAttribute("href", "/ar/sign-up");
  await expect(button.nth(1)).toHaveAttribute("href", "/ar/sign-up?key=starter&cycle=monthly");
  await expect(button.nth(2)).toHaveAttribute("href", "/ar/sign-up?key=family&cycle=monthly");
});

test("a new parent signs up and gets the checkout of the plan they chose", async ({ page }) => {
  const quoted = await mockApi(page);
  await chooseFamily(page);
  await page.locator("#signup-name").fill("Amina");
  await page.locator(".auth-submit").click();
  await page.locator("#signup-email").fill(EMAIL);
  await page.locator("#signup-password").fill("Password123!");
  await page.locator("#signup-confirm").fill("Password123!");
  await page.getByRole("checkbox", { name: /I'm a parent or guardian/ }).check({ force: true });
  await page.getByRole("checkbox", { name: /recording my child's voice/ }).check({ force: true });
  await page.locator(".auth-submit").click();
  const digits = page.locator(".auth-code-digit");
  for (const [index, digit] of ["1", "2", "3", "4"].entries()) await digits.nth(index).fill(digit);
  await page.getByRole("button", { name: "Verify email" }).click();

  await expect(page).toHaveURL(CHECKOUT, LATER);
  const order = page.getByRole("region", { name: "Order summary" });
  await expect(order).toContainText("$171.00 / year");
  expect(quoted).toContainEqual({ plan: { key: "family", cycle: "yearly" } });
});

test("a parent with an account keeps the plan through the other language and log in", async ({
  page,
}) => {
  await mockApi(page);
  await chooseFamily(page);
  await expect(page.locator('a[lang="ar"], a[hreflang="ar"]').first()).toHaveAttribute(
    "href",
    "/ar/sign-up?key=family&cycle=yearly",
  );
  await page.getByRole("link", { name: "Log in" }).last().click();
  await expect(page).toHaveURL(/\/en\/sign-in\?key=family&cycle=yearly$/);
  await expect(page.getByRole("link", { name: /Forgot/ })).toHaveAttribute(
    "href",
    "/en/forgot-password?key=family&cycle=yearly",
  );
  await logIn(page);
  await expect(page).toHaveURL(CHECKOUT, LATER);
});

test("a parent who has that plan already sees their subscription", async ({ page }) => {
  await mockApi(page, { subscription: SUBSCRIPTION });
  await page.goto("/en/sign-in?key=family&cycle=yearly");
  await logIn(page);
  await expect(page).toHaveURL(/\/en\/dashboard\/subscription(\?child=.*)?$/, LATER);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a plan in the address changes nothing for a teacher, nor when it is made up", async ({
  page,
}) => {
  await mockApi(page, { role: "teacher" });
  await page.goto("/en/sign-in?key=family&cycle=yearly");
  await logIn(page);
  await expect(page).toHaveURL(/\/en\/teacher/, LATER);

  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => sessionStorage.clear());
  await mockApi(page);
  await page.goto("/en/sign-in?key=nothing&cycle=yearly");
  await logIn(page);
  await expect(page.locator("#empty-dashboard-title")).toBeVisible(LATER);
});
