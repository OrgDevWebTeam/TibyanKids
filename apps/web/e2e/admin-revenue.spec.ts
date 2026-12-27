import { expect, test, type Page } from "./test";
import { openSignedIn } from "./admin-session";

// The platform's revenue with a mocked API. The numbers themselves are tested in
// apps/api/tests/features/admin/admin-revenue.test.js.
const day = (n: number) => `2026-12-0${n}`;
const values = { revenue: 730050, newUsers: 187, subscribedUsers: 83, payments: 594 };
const week = {
  period: "week",
  range: { from: "2026-11-30", to: day(6) },
  today: day(6),
  timeZone: "Asia/Amman",
  currency: "USD",
  test: false,
  openedOn: "2026-02-01",
  values,
  comparison: {
    from: "2026-11-23",
    to: "2026-11-29",
    label: "week",
    values: { revenue: 688726, newUsers: 187, subscribedUsers: 100, payments: 0 },
  } as object | null,
  grouping: "day",
  points: ["2026-11-30", ...[1, 2, 3, 4, 5, 6].map(day)].map((at, i) => ({
    from: at,
    to: at,
    amount: [94000, 118000, 102000, 96000, 111000, 124000, 85050][i]!,
  })),
  lastIsOpen: false,
  empty: false,
  hasRevenue: true,
  otherCurrencies: [] as object[],
  unknownPayments: 0,
};
const all = {
  ...week,
  period: "all",
  range: { from: "2026-02-01", to: day(6) },
  comparison: null,
  grouping: "month",
  points: Array.from({ length: 11 }, (_, i) => ({
    from: `2026-${String(i + 2).padStart(2, "0")}-01`,
    to: `2026-${String(i + 2).padStart(2, "0")}-28`,
    amount: (i + 1) * 100000,
  })),
  lastIsOpen: true,
};
const empty = { revenue: 0, newUsers: 4, subscribedUsers: 0, payments: 0 };
const record = {
  id: "p1",
  at: "2026-12-05T10:00:00.000Z",
  type: "start",
  amount: 1900,
  plan: "family",
  receipt: "TK-2026-000012" as string | null,
  paidWith: "Visa •••• 1234",
  customer: "Huda Khalil" as string | null,
  coupon: { code: "HALF", percent: 50, offCents: 1900 },
};
const records = (page: number) => ({
  items:
    page === 1
      ? [{ ...record, id: "r1", type: "refund", amount: -700, coupon: null }, record]
      : [{ ...record, id: "p2", type: "renewal", customer: null, receipt: "TK-2026-000001" }],
  currency: "USD",
  timeZone: "Asia/Amman",
  total: 11,
  pages: 2,
  limit: 10,
});
type Reply = { status?: number; json: object; wait?: Promise<void> };

async function openRevenue(
  page: Page,
  reply: (query: string) => Reply,
  { role = "platform_admin", locale = "en", at = "" } = {},
) {
  const asked: string[] = [];
  await page.route("**/api/v1/**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route(/\/api\/v1\/admin\/revenue/, async (r) => {
    const query = new URL(r.request().url()).search;
    asked.push(query);
    const { status = 200, json, wait } = reply(query);
    await wait;
    await r.fulfill({ status, json });
  });
  await page.route(/\/api\/v1\/admin\/revenue\/payments/, (r) => {
    const params = new URL(r.request().url()).searchParams;
    return r.fulfill({ json: records(Number(params.get("page") ?? 1)) });
  });
  await openSignedIn(page, `/${locale}/admin/revenue${at}`, "admin", role);
  return asked;
}
const standard = (query: string) => ({ json: query ? week : all });

test("shows what coupons took off, apart from the revenue", async ({ page }) => {
  const coupons = { payments: 3, free: 1, off: 3800, charged: 1900 };
  await openRevenue(page, () => ({ json: { ...all, coupons } }));
  const box = page.getByRole("region", { name: "Coupons" });
  await expect(box).toContainText("Payments with a coupon3");
  await expect(box).toContainText("Charged for them$19");
  await expect(box).toContainText("Taken off by coupons$38");
  await expect(box).toContainText("Free with a coupon1");
  await expect(page.getByRole("row", { name: /HALF · 50% off/ })).toContainText("$19");
});

test("shows all time, then a named period with its comparison", async ({ page }) => {
  await openRevenue(page, standard);
  const main = page.locator("main");
  await expect(main.getByText("All time · 1 Feb – 6 Dec 2026")).toBeVisible();
  await expect(
    main.getByText("Revenue by month, in USD · December is still in progress"),
  ).toBeVisible();
  await expect(main.getByTestId("open-period")).toHaveAttribute("stroke-dasharray", /\d/);
  await expect(main.getByRole("button", { name: "Show all time" })).toHaveCount(0);
  await expect(main.getByText(/ on last week/)).toHaveCount(0);
  await expect(page.locator("aside:visible nav li")).toHaveCount(10);

  await main.getByRole("button", { name: "This week" }).click();
  await expect(page).toHaveURL(/\?period=week$/);
  await expect(main.getByText("This week · 30 Nov – 6 Dec 2026")).toBeVisible();
  await expect(main.getByRole("button", { name: "This week" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const cards = main.getByTestId("revenue-cards").locator("section");
  await expect(cards.nth(0)).toContainText("$7,300.50");
  await expect(cards.nth(0)).toContainText("Up 6% on last week");
  await expect(cards.nth(1)).toContainText("No change on last week");
  await expect(cards.nth(2)).toContainText("Down 17% on last week");
  // There was nothing the week before, so there is no percentage
  await expect(cards.nth(3)).toHaveText("Payments received594");
  await expect(main.getByTestId("open-period")).toHaveCount(0);
  await main.getByRole("button", { name: "Show all time" }).click();
  await expect(page).toHaveURL(/revenue$/);
  await page.goBack();
  await expect(main.getByText("This week · 30 Nov – 6 Dec 2026")).toBeVisible();
});

test("lists the payments and refunds behind the total, page by page", async ({ page }) => {
  await openRevenue(page, standard);
  const list = page.getByRole("region", { name: "Payments", exact: true });
  await expect(list.getByRole("row", { name: /Refund/ })).toContainText("−$7");
  const paid = list.getByRole("row", { name: /New plan/ });
  for (const words of ["TK-2026-000012", "Huda Khalil", "Family", "Visa •••• 1234", "$19"])
    await expect(paid).toContainText(words);
  await list.getByRole("button", { name: "2", exact: true }).click();
  await expect(list.getByRole("row", { name: /Renewal/ })).toContainText("Deleted account");
  await expect(list.getByText("11–11")).toBeVisible();
});

test("refunds a part of a payment, after the password", async ({ page }) => {
  const paid = {
    ...record,
    refund: { paymentId: "a".repeat(24), left: 1900, refunded: 0, waiting: null as number | null },
  };
  const sent: object[] = [];
  await openRevenue(page, standard);
  await page.route(/\/api\/v1\/admin\/revenue\/payments\?/, (r) =>
    r.fulfill({ json: { ...records(1), items: [paid] } }),
  );
  await page.route("**/api/v1/admin/reauthentication", (r) =>
    r.fulfill({ json: { confirmationId: "one-time", remainingMs: 60000 } }),
  );
  await page.route(/\/revenue\/payments\/a+\/refund$/, (r) => {
    sent.push(r.request().postDataJSON() as object);
    if (sent.length > 1) return r.fulfill({ json: { refund: "done" } });
    paid.refund.waiting = 750;
    return r.fulfill({ status: 502, json: { error: "refund_unclear" } });
  });
  // The month's own list: a dialog opened from the list before it would close with that list
  const month = page.waitForResponse(/\/revenue\/payments\?from=(?!2026-02-01)/);
  await page.getByRole("button", { name: "This month" }).click();
  await month;
  await page.getByRole("button", { name: "Refund TK-2026-000012" }).click();
  const dialog = page.getByRole("dialog");
  const amount = dialog.getByLabel("Amount to refund (USD)");
  await expect(amount).toHaveValue("19.00");
  await amount.fill("20");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByText(/Enter an amount above zero/)).toBeVisible();
  await amount.fill("7.50");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByText("Refund $7.50")).toBeVisible();
  await dialog.getByLabel("Your password").fill("secret");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await expect(dialog.getByText(/won’t be paid twice/)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();

  // The same refund goes on, with the same amount
  await page.getByRole("button", { name: "Check refund TK-2026-000012" }).click();
  await expect(dialog.getByText("Refund $7.50")).toBeVisible();
  await dialog.getByLabel("Your password").fill("secret");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await expect(dialog.getByText(/The refund was sent/)).toBeVisible();
  for (const body of sent) expect(body).toMatchObject({ amountCents: 750, refundedCents: 0 });
});

test("says when the numbers are test payments", async ({ page }) => {
  await openRevenue(page, (query) => ({ json: { ...all, test: !query } }));
  const main = page.locator("main");
  await expect(main.getByText(/not real money/)).toBeVisible();
  await expect(main.getByTestId("revenue-cards")).toContainText("$7,300.50");
  await main.getByRole("button", { name: "This week" }).click();
  await expect(main.getByTestId("revenue-cards")).toContainText("$7,300.50");
  await expect(main.getByText(/not real money/)).toHaveCount(0);
});

test("reads each point with the pointer, the keyboard and a table", async ({ page }) => {
  await openRevenue(page, standard, { at: "?period=week" });
  const main = page.locator("main");
  const chart = main.getByRole("slider");
  const tooltip = main.getByTestId("chart-tooltip");
  await chart.focus();
  await expect(tooltip).toHaveText("6 December$850.50");
  await page.keyboard.press("ArrowLeft");
  await expect(tooltip).toHaveText("5 December$1,240");
  await expect(chart).toHaveAttribute("aria-valuetext", "5 December: $1,240");
  await page.keyboard.press("Home");
  await expect(tooltip).toHaveText("30 November$940");
  await chart.blur();
  await expect(tooltip).toHaveCount(0);
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await expect(tooltip).toHaveText("3 December$960");
  await expect(main.locator("table").first().locator("tbody tr")).toHaveCount(7);
  await expect(main.locator("table").first().locator("tbody tr").nth(5)).toHaveText(
    "5 December$1,240",
  );
});

test("asks for two valid dates, and takes the highlight off", async ({ page }) => {
  const asked = await openRevenue(
    page,
    (query) => ({
      json: query.includes("from")
        ? {
            ...week,
            period: "custom",
            range: { from: "2026-09-01", to: "2026-11-30" },
            comparison: {
              ...week.comparison,
              from: "2026-06-01",
              to: "2026-08-31",
              label: "months",
            },
            grouping: "week",
          }
        : week,
    }),
    { at: "?period=week" },
  );
  const main = page.locator("main");
  await expect(main.getByText(/This week · /)).toBeVisible();
  await expect(main.getByLabel("From date")).toHaveValue("");
  await main.getByLabel("To date").fill("2026-12-07");
  await expect(main.getByRole("alert")).toHaveText("Choose dates up to today.");
  await expect(main.getByRole("button", { name: "This week" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await main.getByLabel("To date").fill("2026-08-30");
  await main.getByLabel("From date").fill("2026-09-01");
  await expect(main.getByRole("alert")).toHaveText("The To date is before the From date.");
  await expect(main.getByLabel("To date")).toHaveAccessibleDescription(/before the From date/);
  expect(asked.some((query) => query.includes("from"))).toBe(false);
  await main.getByLabel("To date").fill("2026-11-30");
  await expect(page).toHaveURL(/\?from=2026-09-01&to=2026-11-30$/);
  await expect(main.getByText("1 Sep – 30 Nov 2026", { exact: true })).toBeVisible();
  await expect(main.getByText("Up 6% on Jun–Aug")).toBeVisible();
  await main.getByRole("slider").focus();
  await expect(main.getByTestId("chart-tooltip")).toContainText("Week of 6 December");
  await main.getByRole("button", { name: "This month" }).click();
  await expect(main.getByLabel("From date")).toHaveValue("");
});

test("shows nothing of one period under another, and only the latest answer", async ({ page }) => {
  let release = () => {};
  const slow = new Promise<void>((resolve) => (release = resolve));
  await openRevenue(page, (query) =>
    query.includes("month")
      ? { json: { ...week, values: { ...values, newUsers: 999 } }, wait: slow }
      : standard(query),
  );
  const main = page.locator("main");
  await expect(main.getByText("$7,300.50")).toBeVisible();
  await main.getByRole("button", { name: "This month" }).click();
  await expect(main.getByText("Loading revenue…")).toHaveCount(2);
  await expect(main.getByText("$7,300.50")).toHaveCount(0);
  await main.getByRole("button", { name: "This week" }).click();
  await expect(main.getByText("187")).toBeVisible();
  release();
  await page.waitForTimeout(300);
  await expect(main.getByText("999")).toHaveCount(0);
});

test("explains an empty period, and one before the platform opened", async ({ page }) => {
  const none = { ...week, values: empty, comparison: null, empty: true, period: "custom" };
  await openRevenue(
    page,
    (query) => ({
      json: query.includes("2026-01")
        ? { ...none, range: { from: "2026-01-01", to: "2026-01-31" } }
        : query
          ? none
          : all,
    }),
    { at: "?from=2026-01-01&to=2026-01-31" },
  );
  const main = page.locator("main");
  await expect(main.getByText("No revenue in these dates")).toBeVisible();
  await expect(main.getByText(/The platform opened on 1 Feb 2026/)).toBeVisible();
  await expect(main.getByTestId("revenue-cards").locator("section").nth(0)).toContainText("$0");
  await expect(main.getByTestId("revenue-cards").locator("section").nth(1)).toContainText("4");
  await expect(main.getByRole("slider")).toHaveCount(0);
  await main.getByRole("button", { name: "This week" }).click();
  await expect(main.getByText("Choose different dates, or show all time.")).toBeVisible();
  await main.getByRole("button", { name: "Show all time" }).last().click();
  await expect(main.getByRole("slider")).toBeVisible();
});

test("offers nothing more when there was never any revenue, and says what it left out", async ({
  page,
}) => {
  await openRevenue(page, () => ({
    json: {
      ...all,
      values: empty,
      empty: true,
      hasRevenue: false,
      otherCurrencies: [{ currency: "JOD", payments: 2, amount: 18625 }],
      unknownPayments: 1,
    },
  }));
  const main = page.locator("main");
  await expect(main.getByText("No revenue yet")).toBeVisible();
  await expect(main.getByRole("button", { name: "Show all time" })).toHaveCount(0);
  await expect(main.getByText(/2 payments in another currency, in these dates/)).toContainText(
    "18.625 JOD",
  );
  await expect(main.getByText(/1 older payment/)).toBeVisible();
});

test("shows dashes after a failure and retries the same period", async ({ page }) => {
  let answer: Reply = { status: 503, json: {} };
  const asked = await openRevenue(page, () => answer, { at: "?period=month" });
  const main = page.locator("main");
  await expect(main.getByText("Couldn’t load revenue")).toBeVisible();
  await expect(main.getByTestId("revenue-cards").locator("strong")).toHaveText([
    "—",
    "—",
    "—",
    "—",
  ]);
  await expect(main.getByText("Revenue over time")).toHaveCount(0);
  await expect(main.getByRole("button", { name: "This month" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  answer = { json: week };
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(main.getByText("$7,300.50")).toBeVisible();
  expect(new Set(asked)).toEqual(new Set(["?period=month"]));
});

test("draws a negative day under zero, and one point alone", async ({ page }) => {
  const points = [1900, -700, 0].map((amount, i) => ({ from: day(i + 1), to: day(i + 1), amount }));
  await openRevenue(page, (query) => ({
    json: { ...week, points: query.includes("week") ? points.slice(0, 1) : points },
  }));
  const main = page.locator("main");
  await main.getByRole("slider").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(main.getByTestId("chart-tooltip")).toHaveText("2 December−$7");
  await main.getByRole("button", { name: "This week" }).click();
  await expect(main.locator("table").first().locator("tbody tr")).toHaveCount(1);
  await main.getByRole("slider").focus();
  await expect(main.getByTestId("chart-tooltip")).toHaveText("1 December$19");
});

test("tells staff of another role, and asks for nothing", async ({ page }) => {
  for (const role of ["content_admin", "reviewer"]) {
    const asked = await openRevenue(page, standard, { role });
    await expect(page.getByText("Only Platform Admins can see revenue")).toBeVisible();
    const name = role === "reviewer" ? "Review Admin" : "Content Admin";
    await expect(page.getByText(`Your role is ${name}.`, { exact: false })).toBeVisible();
    expect(asked).toEqual([]);
    await page.evaluate(() => localStorage.clear());
  }
});

test("fits a tablet in Arabic and the dark theme, with time from right to left", async ({
  page,
}) => {
  await openRevenue(page, standard, { locale: "ar", at: "?period=week" });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByRole("button", { name: "الوضع الداكن" }).first().click();
  const main = page.locator("main");
  await expect(main.getByText(/^ارتفاع .*6.*عن الأسبوع الماضي$/)).toBeVisible();
  await main.getByRole("slider").focus();
  await page.keyboard.press("ArrowRight");
  await expect(main.getByTestId("chart-tooltip")).toContainText("5 ديسمبر");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
