import { test, expect, type Page, type Route } from "@playwright/test";
import { openSignedIn } from "./admin-session";

// The audit log (FE-14) with synthetic data: the API answers are mocked, so every state of the
// Figma section (Default, Event detail, Export, Large result set, Empty, Error, No permission)
// can be shown without a real platform admin or thousands of events.

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/admin/shell", (route) =>
    route.fulfill({ json: { status: "success", unread: 0, openReports: 0 } }),
  );
});

const ADMIN = { id: "e2e-admin-0001", role: "platform_admin" };

const EVENTS = [
  {
    _id: "aud00000000000000000a001",
    actorId: "e2e-admin-0001",
    actorRole: "platform_admin",
    actorName: "Huda Saleh",
    action: "role.changed",
    result: "success",
    targetType: "User",
    targetId: "user0000000000000000b001",
    targetName: "Omar Nasser",
    targetRole: "teacher",
    meta: { fromRole: "parent", toRole: "teacher", requestId: "req-e2e-1" },
    createdAt: "2026-12-06T08:42:08.000Z",
  },
  {
    _id: "aud00000000000000000a002",
    actorId: "user0000000000000000b002",
    actorRole: "parent",
    action: "access.denied",
    result: "denied",
    targetType: "Child",
    targetId: "child000000000000000c001",
    targetName: "Sara Ahmed",
    meta: { reason: "not_permitted", route: "POST /api/v1/admin" },
    createdAt: "2026-12-06T07:10:00.000Z",
  },
];

type Answer = { status: number; body?: unknown };

/** Answers the audit list with `answer` and keeps the addresses the page asked for. */
async function mockAudit(page: Page, answer: (url: URL) => Answer) {
  const asked: URL[] = [];
  await page.route("**/api/v1/admin/audit-events?**", (route: Route) => {
    const url = new URL(route.request().url());
    asked.push(url);
    const { status, body } = answer(url);
    return route.fulfill({ status, json: body ?? { status: "error" } });
  });
  return asked;
}

function list(total: number, items = EVENTS, page = 1, limit = 20) {
  return {
    status: 200,
    body: { status: "success", total, page, pages: Math.ceil(total / limit), items },
  };
}

/** Opens the audit log, with the synthetic admin signed in. */
async function signInAsAdmin(page: Page) {
  await page.route("**/api/v1/health", (route) => route.fulfill({ json: { status: "ok" } }));
  await page.route("**/api/v1/admin/dashboard?**", (route) =>
    route.fulfill({ status: 503, json: { status: "error" } }),
  );
  await openSignedIn(page, "/en/admin/audit", ADMIN.id, ADMIN.role);
  await expect(page).toHaveURL(/\/en\/admin\/audit/);
  // The address changes a moment before the page shows: wait for the page itself.
  await expect(page.getByRole("heading", { name: "Audit log", exact: true })).toBeVisible();
}

test("platform shell shows scoped counters and collapses the navigation on tablet", async ({
  page,
}) => {
  await mockAudit(page, () => list(2));
  await page.route("**/api/v1/admin/shell", (route) =>
    route.fulfill({ json: { status: "success", unread: 7, openReports: 5, newReports: 3 } }),
  );
  await signInAsAdmin(page);
  const nav = page.locator("aside nav:visible");
  await expect(nav.locator("li")).toHaveText([
    "Dashboard",
    "Users",
    "Sessions",
    "Support Flags",
    "Audit Log",
    "Subscriptions",
    "Revenue",
    "Reports3",
    "Emails",
    "Settings",
  ]);
  await expect(nav.locator("a[aria-current=page]")).toHaveText("Audit Log");
  await expect(nav.getByRole("link", { name: /Reports/ })).toContainText("3");
  await expect(nav.getByRole("link", { name: "Support Flags", exact: true })).toHaveAttribute(
    "href",
    "/en/admin/support-flags",
  );
  await expect(page.locator("main")).toHaveCSS("padding-left", "32px");
  await page.locator("header").getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByText("Unread notifications 7")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(page.locator("main")).toHaveCSS("padding-left", "24px");
  await expect(page.locator("aside:visible")).toHaveCSS("width", "64px");
  await page.getByRole("button", { name: "Dark mode" }).first().click();
  await expect(page.getByRole("button", { name: "Dark mode" }).first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("link", { name: "العربية" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(nav.locator("a[aria-current=page]")).toHaveText("سجل التدقيق");
});

test("keeps the count private during loading and retries a custom date range", async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const asked = await mockAudit(page, () => list(2));
  await page.route(
    "**/api/v1/admin/audit-events?**",
    async (route) => {
      await gate;
      await route.fallback();
    },
    { times: 1 },
  );
  await signInAsAdmin(page);
  await expect(page.locator("main section[aria-busy=true]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export", exact: true })).toBeDisabled();
  release();
  await expect(page.getByRole("row")).toHaveCount(3);
  await page.locator("#audit-range").selectOption("custom");
  await page.locator("input[type=date]").first().fill("2026-12-02");
  await expect(page).toHaveURL(/start=2026-12-02/);
  await page.locator("input[type=date]").last().fill("2026-12-01");
  await expect(page).toHaveURL(/end=2026-12-01/);
  await expect(page.getByRole("alert")).toBeVisible();
  await page.locator("input[type=date]").last().fill("2026-12-03");
  await expect.poll(() => asked.at(-1)?.searchParams.get("to")).toMatch(/^2026-12-0[34]/);
});
test("keeps a filter that is followed by another before the page has rendered", async ({
  page,
}) => {
  await mockAudit(page, () => list(2));
  await signInAsAdmin(page);
  await expect(page.getByRole("row")).toHaveCount(3);
  await page.evaluate(() => {
    const choose = (id: string, value: string) => {
      const select = document.querySelector<HTMLSelectElement>(id)!;
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    };
    // The router writes the address first and React renders it later. This is the moment between.
    const push = history.pushState.bind(history);
    history.pushState = (...args) => {
      push(...args);
      history.pushState = push;
      queueMicrotask(() => choose("#audit-result", "denied"));
    };
    choose("#audit-type", "role.changed");
  });
  await expect(page).toHaveURL(/result=denied/);
  await expect(page).toHaveURL(/type=role.changed/);
});
test("lists the events and filters them by result", async ({ page }) => {
  const asked = await mockAudit(page, (url) =>
    url.searchParams.get("result") === "denied" ? list(1, [EVENTS[1]!]) : list(2),
  );
  await signInAsAdmin(page);

  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
  await expect(page.getByText("2 events · last 7 days")).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(3);
  await expect(page.getByRole("table").getByText("Role change")).toBeVisible();
  await expect(page.getByText("Showing 1–2 of 2")).toBeVisible();

  await page.getByRole("combobox", { name: "Result" }).selectOption("denied");
  await expect(page).toHaveURL(/result=denied/);
  await expect(page.getByRole("row")).toHaveCount(2);
  expect(asked.at(-1)?.searchParams.get("result")).toBe("denied");
  expect(asked.at(-1)?.searchParams.get("from")).toBeTruthy();
});

test("names the actor and the target with their ids, and filters by risk and area", async ({
  page,
}) => {
  const asked = await mockAudit(page, (url) =>
    url.searchParams.get("risk") === "high" ? list(1, [EVENTS[0]!]) : list(2),
  );
  await signInAsAdmin(page);

  const rows = page.getByRole("row");
  for (const text of [
    "Huda Saleh",
    "Platform Admin",
    "e2e-admin-0001",
    "Omar Nasser",
    "Teacher",
    "user0000000000000000b001",
    "High risk",
  ])
    await expect(rows.nth(1).getByText(text, { exact: true })).toBeVisible();
  await expect(rows.nth(2)).toContainText("Deleted account");
  await expect(rows.nth(2)).toContainText("Child of Sara Ahmed");
  await expect(rows.nth(2)).toContainText("child000000000000000c001");

  await page.getByRole("combobox", { name: "Risk level" }).selectOption("high");
  await expect(page).toHaveURL(/risk=high/);
  await expect(rows).toHaveCount(2);
  expect(asked.at(-1)?.searchParams.get("risk")).toBe("high");
  // Only the event types that are left
  const type = page.getByRole("combobox", { name: "Event type" });
  await expect(type.locator("option", { hasText: "Role change" })).toHaveCount(1);
  await expect(type.locator("option", { hasText: "Signed in" })).toHaveCount(0);
  await type.selectOption("role.changed");
  await page.getByRole("combobox", { name: "Area" }).selectOption("payments");
  await expect(page).toHaveURL(/category=payments/);
  await expect(page).not.toHaveURL(/type=/);

  await page.getByRole("button", { name: "View details" }).first().click();
  await page.getByRole("button", { name: "Everything about this target" }).click();
  await expect.poll(() => asked.at(-1)?.searchParams.get("q")).toBe("user0000000000000000b001");
  expect(asked.at(-1)?.searchParams.get("risk")).toBeNull();
});

test("says which coupon was used, and an admin's change or cancellation of a plan", async ({
  page,
}) => {
  const plan = { ...EVENTS[0]!, targetName: "Sara Ahmed", targetRole: "parent" };
  await mockAudit(page, () =>
    list(3, [
      {
        ...plan,
        _id: "aud00000000000000000b001",
        action: "subscription.plan_changed",
        meta: {
          oldValue: "starter, monthly, active",
          newValue: "family, monthly, granted, +2 months",
        },
      },
      {
        ...plan,
        _id: "aud00000000000000000b002",
        action: "subscription.cancelled",
        meta: { oldValue: "family, monthly, active", newValue: "ends 2027-01-31" },
      },
      {
        ...plan,
        _id: "aud00000000000000000b003",
        actorRole: "parent",
        action: "coupon.used",
        targetType: "Coupon",
        targetName: "EID20",
        meta: { field: "EID20", newValue: "20% off, -3.80 USD, family, monthly" },
      },
    ] as unknown as typeof EVENTS),
  );
  await signInAsAdmin(page);
  const rows = page.getByRole("row");
  await expect(rows.nth(1)).toContainText("Plan changed by an admin");
  await expect(rows.nth(1)).toContainText(
    "Starter · Monthly · Active → Family · Monthly · Given by an admin · 2 more months free",
  );
  await expect(rows.nth(2)).toContainText("Plan cancelled by an admin");
  await expect(rows.nth(2)).toContainText("Family · Monthly · Active → Ends 2027-01-31");
  await expect(rows.nth(3)).toContainText("Coupon used");
  await expect(rows.nth(3)).toContainText("20% off · -3.80 USD · Family · Monthly");
  await page.getByRole("button", { name: "View details" }).nth(1).click();
  await expect(page.getByRole("dialog")).toContainText("Ends 2027-01-31");
});

test("opens an event in a read-only sheet", async ({ page }) => {
  await mockAudit(page, () => list(2));
  await signInAsAdmin(page);

  await page.getByRole("button", { name: "View details" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Role change" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("aud00000000000000000a001")).toBeVisible();
  await expect(sheet.getByText("High risk")).toBeVisible();
  await expect(sheet.getByText("Parent → Teacher")).toBeVisible();
  await expect(sheet.getByText("req-e2e-1")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
});

test("warns about a large result set and exports the newest 5,000 as CSV", async ({ page }) => {
  await mockAudit(page, () => list(48210));
  await page.route("**/api/v1/admin/audit-events/export", (route) => {
    expect(route.request().method()).toBe("POST");
    expect(new URL(route.request().url()).search).toBe("");
    expect(route.request().postDataJSON()).toMatchObject({
      reason: "incident",
      format: "csv",
      password: "example",
    });
    return route.fulfill({
      status: 200,
      body: "createdAt,action,result,actorId,actorRole,targetType,targetId,meta\n",
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": 'attachment; filename="audit-events-2026-12-06.csv"',
        "X-Export-Truncated": "true",
      },
    });
  });
  await signInAsAdmin(page);

  await expect(page.getByText("Large result set")).toBeVisible();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Export 5,000 events?" });
  await expect(dialog.getByText("This is a large export")).toBeVisible();

  await expect(dialog.getByRole("button", { name: "Export 5,000 events" })).toBeDisabled();
  await dialog.locator("#audit-export-reason").selectOption("incident");
  await page.route("**/admin/reauthentication", (r) =>
    r.fulfill({ json: { confirmationId: "context", remainingMs: 300000 } }),
  );
  await dialog.getByRole("button", { name: "Export 5,000 events" }).click();
  const verification = page.getByRole("dialog", { name: "Confirm it’s you" });
  await verification.locator("input[type=password]").fill("example");
  const download = page.waitForEvent("download");
  await verification.getByRole("button", { name: "Confirm and apply" }).click();
  await page
    .getByRole("dialog", { name: "Identity confirmed" })
    .getByRole("button", { name: "Done" })
    .click();
  expect((await download).suggestedFilename()).toBe("audit-events-2026-12-06.csv");
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/last download contains only/)).toBeVisible();
});

test("says when no events match and clears the filters", async ({ page }) => {
  await mockAudit(page, (url) => (url.searchParams.get("action") ? list(0, []) : list(2)));
  await signInAsAdmin(page);

  await page.getByRole("combobox", { name: "Event type" }).selectOption("consent.withdrawn");
  await expect(page.getByRole("heading", { name: "No events match these filters" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Export", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/admin\/audit$/);
  await expect(page.getByText("Showing 1–2 of 2")).toBeVisible();
});

test("filters by the newer actions, such as a lesson the teacher cancelled", async ({ page }) => {
  const cancelled = {
    _id: "aud00000000000000000a003",
    actorId: "user0000000000000000b003",
    actorRole: "teacher",
    action: "booking.cancelled",
    result: "success",
    targetType: "Booking",
    targetId: "book0000000000000000d001",
    createdAt: "2026-12-06T09:00:00.000Z",
  };
  const asked = await mockAudit(page, (url) =>
    url.searchParams.get("action") === "booking.cancelled" ? list(1, [cancelled]) : list(2),
  );
  await signInAsAdmin(page);

  const type = page.getByRole("combobox", { name: "Event type" });
  await expect(type.locator("option", { hasText: "Password changed" })).toHaveCount(1);
  await type.selectOption("booking.cancelled");
  await expect(page.getByRole("row")).toHaveCount(2);
  await expect(page.getByRole("table").getByText("Lesson cancelled")).toBeVisible();
  expect(asked.at(-1)?.searchParams.get("action")).toBe("booking.cancelled");
});

test("offers to try again when the log does not load", async ({ page }) => {
  let calls = 0;
  await mockAudit(page, () => (++calls === 1 ? { status: 500 } : list(2)));
  await signInAsAdmin(page);

  await expect(page.getByText("Couldn't load audit events")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Showing 1–2 of 2")).toBeVisible();
});

test("explains when the account may not read the log", async ({ page }) => {
  await mockAudit(page, () => ({ status: 403 }));
  await signInAsAdmin(page);

  await expect(
    page.getByRole("heading", { name: "The full audit log is limited to Platform Admins" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Export", exact: true })).toBeDisabled();
});

test("role tabs use historical roles, private search stays out of navigation and payment filters are separate", async ({
  page,
}) => {
  const asked = await mockAudit(page, () => list(2));
  await page.route("**/api/v1/admin/audit-events/payments?**", (r) =>
    r.fulfill({
      json: {
        status: "success",
        total: 1,
        pages: 1,
        page: 1,
        items: [
          {
            _id: "a".repeat(24),
            createdAt: "2026-10-01T10:00:00Z",
            amountCents: 1525,
            currency: "USD",
            kind: "renewal",
            status: "paid",
            plan: { key: "example" },
          },
        ],
      },
    }),
  );
  await signInAsAdmin(page);
  await page.locator("#audit-search").fill("example");
  for (const [label, role] of [
    ["Content Admin", "content_admin"],
    ["Review Admin", "reviewer"],
    ["Teacher", "teacher"],
  ] as const) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await expect.poll(() => asked.at(-1)?.searchParams.get("role")).toBe(role);
    expect(asked.at(-1)?.searchParams.get("q")).toBe("example");
    expect(page.url()).not.toContain("example");
  }
  await page.getByRole("button", { name: "Payment state" }).click();
  await page.locator("#payment-state").selectOption("paid");
  await expect(page.getByRole("table")).toContainText("15.25");
  await expect(page.getByRole("button", { name: "Export", exact: true })).toBeDisabled();
  await page.getByRole("table").getByRole("button").click();
  await expect(page.getByRole("dialog")).toContainText("USD");
});
test("reads right to left in Arabic", async ({ page }) => {
  await mockAudit(page, () => list(2));
  await signInAsAdmin(page);
  await page.getByRole("link", { name: "العربية" }).first().click();

  await expect(page).toHaveURL(/\/ar\/admin\/audit/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "سجل التدقيق" })).toBeVisible();
});
