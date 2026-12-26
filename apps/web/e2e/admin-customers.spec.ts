import { test, expect } from "@playwright/test";
import { openSignedIn } from "./admin-session";

const users = ["parent", "teacher", "reviewer", "platform_admin"].map((role, i) => ({
  id: i === 3 ? "test" : String(i + 1).repeat(24),
  name: "Example " + i,
  email: "test" + i + "@example.org",
  role,
  status: "active",
}));
// Customers are parents only
const parents = [0, 1, 2].map((i) => ({
  id: "abc"[i]!.repeat(24),
  name: "Parent " + i,
  email: "parent" + i + "@example.org",
  role: "parent",
  status: "active",
  lastActiveAt: i ? null : "2026-12-20T09:30:00.000Z",
}));
const list = "**/api/v1/admin/users?**";
const data = { accounts: 3, total: 3, needAttention: 0, pages: 1, page: 1, users: parents };
test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/admin/shell", (route) =>
    route.fulfill({ json: { status: "success", openReports: 0, unread: 0 } }),
  );
  await page.route("**/api/v1/health", (route) => route.fulfill({ json: { status: "ok" } }));
  await page.route("**/api/v1/admin/dashboard?**", (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.route(list, (route) => route.fulfill({ json: data }));
  await page.route(/\/api\/v1\/admin\/users\/[a-f0-9]{24}(?:\?scope=staff)?$/, (route) => {
    const row = [...parents, ...users].find((u) =>
      new URL(route.request().url()).pathname.endsWith(u.id),
    );
    return route.fulfill({ json: { user: { ...row, children: 2, upcomingGroups: 3 } } });
  });
  await page.route("**/admin/users/check-email", (route) =>
    route.fulfill({ json: { available: true, account: null } }),
  );
  await openSignedIn(page, "/en/admin/users/customers", "test", "platform_admin");
});

test("verification clears credentials, expires, restarts and shows operation failure", async ({
  page,
}) => {
  let issued = 0,
    calls = 0;
  await page.route("**/admin/reauthentication", (r) =>
    r.fulfill({ json: { confirmationId: String(++issued), remainingMs: 300000 } }),
  );
  await page.route("**/api/v1/admin/users", async (r) => {
    const body = r.request().postDataJSON();
    expect(body.confirmationId).toBe(String(issued));
    calls++;
    if (calls === 1)
      return r.fulfill({
        status: 403,
        json: { error: "wrong_password", remaining: 7, lockSeconds: 900 },
      });
    if (calls === 2) return r.fulfill({ status: 409, json: { error: "confirmation_expired" } });
    return r.fulfill({ status: 409, json: { status: "fail" } });
  });
  await page.getByRole("link", { name: "Staff", exact: true }).click();
  await page.getByRole("button", { name: "Create staff user" }).click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Name").fill("Example");
  await modal.getByLabel("Email").fill("example@example.org");
  await modal.getByRole("combobox").selectOption("reviewer");
  await modal.getByRole("button", { name: "Continue" }).click();
  const field = modal.getByLabel("Your password", { exact: true });
  await expect(field).toHaveAttribute("type", "password");
  await modal.getByRole("button", { name: "Show password" }).click();
  await expect(field).toHaveAttribute("type", "text");
  const submit = async () => {
    await field.fill("example");
    await modal.getByRole("button", { name: "Confirm and apply" }).click();
  };
  await submit();
  await expect(modal).toContainText("lockout 7");
  await expect(field).toHaveValue("");
  await expect(field).toHaveAttribute("type", "password");
  await submit();
  await modal.getByRole("button", { name: "Start again" }).click();
  await submit();
  await expect(modal.getByRole("button", { name: "Done" })).toBeVisible();
  await expect(modal).not.toContainText("Identity confirmed");
  expect(calls).toBe(3);
});
test("parents only, last activity, filter requests, empty state, retry and RTL tablet", async ({
  page,
}) => {
  const main = page.locator("main");
  await expect(main.locator("tbody tr")).toHaveCount(3);
  await expect(main.getByRole("cell", { name: "Parent", exact: true })).toHaveCount(0);
  await expect(main.getByRole("columnheader", { name: "Role" })).toHaveCount(0);
  await expect(main.getByRole("combobox", { name: "Role" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Create staff user" })).toHaveCount(0);
  await expect(main.locator("tbody tr").first().locator("time")).toContainText("Dec 20, 2026");
  await expect(main.locator("tbody time")).toHaveCount(1);
  let offline = true;
  await page.route(list, (route) =>
    offline
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: { ...data, users: [], total: 0, pages: 0 } }),
  );
  await main.getByRole("combobox", { name: "Status" }).selectOption("suspended");
  await expect(main.getByText("Couldn’t load customers")).toBeVisible();
  offline = false;
  const pending = page.waitForRequest((r) => r.url().includes("status=suspended"));
  await main.getByText("Try again").click();
  expect((await pending).url()).toContain("scope=customers");
  await expect(main.getByText("No customers match these filters")).toBeVisible();
  await main.getByRole("searchbox").fill("test0");
  await expect(main.locator("[aria-busy=true]")).toBeVisible();
  await expect(main.getByText("No customers match these filters")).toBeVisible();
  expect(page.url()).not.toContain("test0");
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByRole("button", { name: "Dark mode" }).first().click();
  await page.getByRole("link", { name: "العربية" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(main.getByRole("heading", { name: "العملاء", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test("bulk suspension checks linked counts, confirms each request and stops on failure", async ({
  page,
}) => {
  await page.route("**/admin/reauthentication", (r) =>
    r.fulfill({
      json: {
        confirmationId: "bulk-context-" + r.request().postDataJSON().path.split("/")[2],
        remainingMs: 300000,
      },
    }),
  );
  const ids: string[] = [];
  let leaked = false;
  function inspect(value: string) {
    if (/bulk-context-|bulk-test-credential/.test(value)) leaked = true;
  }
  page.on("request", (req) => inspect(req.url()));
  page.on("console", (msg) => inspect(msg.text()));
  await page.route("**/admin/users/*/suspend", async (route) => {
    const request = route.request();
    expect(request.postDataJSON()).toEqual({
      password: "bulk-test-credential",
      reason: "security",
      confirmationId: "bulk-context-" + request.url().split("/").at(-2),
    });
    ids.push(request.url().split("/").at(-2)!);
    await route.fulfill({ status: ids.length === 1 ? 200 : 409, json: {} });
  });
  const main = page.locator("main");
  for (const index of [0, 1, 2]) await main.getByRole("checkbox").nth(index).check();
  await expect(main.getByRole("button", { name: "Add support flag" })).toBeEnabled();
  await main.getByRole("button", { name: "Suspend", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Children who will lose access 2/)).toHaveCount(3);
  await dialog.getByRole("combobox").selectOption("security");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.locator("input[type=password]").fill("bulk-test-credential");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await expect(main.getByText(/Stopped at this account/)).toContainText("Not attempted 1");
  expect(ids).toEqual(parents.slice(0, 2).map((row) => row.id));
  expect(leaked).toBe(false);
  expect(
    await page.evaluate(() =>
      /bulk-context-|bulk-test-credential/.test(
        JSON.stringify([localStorage, sessionStorage, location.href]),
      ),
    ),
  ).toBe(false);
});
test("a parent and a staff member are deactivated, and opened again", async ({ page }) => {
  const calls: string[] = [];
  await page.route("**/admin/reauthentication", (r) =>
    r.fulfill({ json: { confirmationId: "context", remainingMs: 300000 } }),
  );
  await page.route(/\/admin\/users\/\w+\/(deactivate|reactivate)$/, (r) => {
    const { reason } = r.request().postDataJSON();
    calls.push(new URL(r.request().url()).pathname.split("/").slice(-2).join(" ") + " " + reason);
    return r.fulfill({ json: { auditId: "f".repeat(24), sessionsRevoked: true } });
  });
  const main = page.locator("main");
  const dialog = page.getByRole("dialog");
  const confirm = async () => {
    await dialog.getByRole("button", { name: "Continue" }).click();
    await dialog.locator("input[type=password]").fill("example");
    await dialog.getByRole("button", { name: "Confirm and apply" }).click();
    await dialog.getByRole("button", { name: "Done" }).click();
  };
  await main.getByRole("button", { name: "Active", exact: true }).first().click();
  await main.getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect(dialog).toContainText("they are told the account is deactivated");
  await expect(dialog).toContainText("Children who will lose access 2");
  await dialog.getByRole("combobox").selectOption("asked_by_owner");
  await confirm();
  await expect(main.getByText("Account changes confirmed 1")).toBeVisible();

  const [teacher, reviewer] = [users[1]!, { ...users[2]!, status: "deactivated" }];
  await page.route(list, (r) => r.fulfill({ json: { ...data, users: [teacher, reviewer] } }));
  await main.getByRole("link", { name: "Staff", exact: true }).click();
  await expect(main.getByRole("heading", { name: "Staff", exact: true })).toBeVisible();
  await main.getByRole("button", { name: "Active", exact: true }).click();
  await main.getByRole("button", { name: "Deactivate", exact: true }).click();
  await dialog.getByRole("combobox").selectOption("left_the_team");
  await confirm();
  await expect(main.getByText(/Deactivated\. Sessions revoked\./)).toContainText("Example 1");

  // A deactivated account can only be opened again, or deleted
  await page.route("**/admin/users/" + reviewer.id, (r) => r.fulfill({ json: { user: reviewer } }));
  await main.getByRole("button", { name: "Deactivated", exact: true }).click();
  await expect(main.getByRole("button", { name: "Suspend", exact: true })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Deactivate", exact: true })).toHaveCount(0);
  await main.getByRole("button", { name: "Activate", exact: true }).click();
  await confirm();
  expect(calls).toEqual([
    parents[0]!.id + " deactivate asked_by_owner",
    teacher.id + " deactivate left_the_team",
    reviewer.id + " reactivate undefined",
  ]);
});
test("an account is deleted for good, after its email is typed", async ({ page }) => {
  const calls: unknown[] = [];
  await page.route("**/admin/reauthentication", (r) =>
    r.fulfill({ json: { confirmationId: "context", remainingMs: 300000 } }),
  );
  await page.route(/\/admin\/users\/\w+\/delete$/, (r) => {
    calls.push(r.request().postDataJSON());
    return r.fulfill({ json: { auditId: "f".repeat(24), sessionsRevoked: true } });
  });
  const main = page.locator("main");
  const dialog = page.getByRole("dialog");
  await main.getByRole("button", { name: "Active", exact: true }).first().click();
  await main.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(dialog).toContainText("Deleting is permanent and cannot be undone");
  await expect(dialog).toContainText("Children who will be deleted with it 2");
  await dialog.getByRole("combobox").selectOption("asked_by_owner");
  const email = dialog.getByLabel("Type the account’s email to confirm");
  await email.fill("someone@example.org");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByText("This is not the account’s email")).toBeVisible();
  await email.fill(parents[0]!.email);
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.locator("input[type=password]").fill("example");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(main.getByText("Account deleted permanently.")).toBeVisible();
  expect(calls).toEqual([
    {
      reason: "asked_by_owner",
      email: parents[0]!.email,
      password: "example",
      confirmationId: "context",
    },
  ]);

  // A teacher who still has children cannot be deleted yet
  await page.route(list, (r) => r.fulfill({ json: { ...data, users: [users[1]] } }));
  await main.getByRole("link", { name: "Staff", exact: true }).click();
  await expect(main.getByRole("heading", { name: "Staff", exact: true })).toBeVisible();
  await expect(main.getByText(users[1]!.email)).toBeVisible();
  await main.getByRole("button", { name: "Active", exact: true }).click();
  await main.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(dialog.getByText("This teacher still has children")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Continue" })).toBeDisabled();
});
test("a staff account cannot take an email that is already used", async ({ page }) => {
  let used = true;
  await page.route("**/admin/users/check-email", (r) =>
    r.fulfill({
      json: used
        ? { available: false, account: { id: "a", role: "parent", status: "active" } }
        : { available: true, account: null },
    }),
  );
  await page.route("**/admin/reauthentication", (r) =>
    r.fulfill({ json: { confirmationId: "context", remainingMs: 300000 } }),
  );
  await page.getByRole("link", { name: "Staff", exact: true }).click();
  await page.getByRole("button", { name: "Create staff user" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Example");
  await dialog.getByLabel("Email").fill(parents[0]!.email);
  await dialog.getByRole("combobox").selectOption("teacher");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByRole("alert")).toContainText("already used by another account");
  await expect(dialog.getByRole("alert")).toContainText("Parent · Active");
  await expect(dialog.locator("input[type=password]")).toHaveCount(0);
  used = false;
  await dialog.getByLabel("Email").fill("new@example.org");
  await expect(dialog.getByText("already used by another account")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.locator("input[type=password]")).toBeVisible();
});
test("accounts are exported from the list and from the details", async ({ page }) => {
  const sent: unknown[] = [];
  await page.route("**/admin/reauthentication", (r) =>
    r.fulfill({ json: { confirmationId: "context", remainingMs: 300000 } }),
  );
  await page.route("**/admin/users/export", (r) => {
    sent.push(r.request().postDataJSON());
    return r.fulfill({
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": 'attachment; filename="tibyan-account-details-2026-12-21.csv"',
      },
      body: "User ID\r\n",
    });
  });
  const main = page.locator("main");
  const dialog = page.getByRole("dialog");
  async function run() {
    await dialog.getByRole("combobox").selectOption("family_request");
    await dialog.getByRole("button", { name: "Continue" }).click();
    await dialog.locator("input[type=password]").fill("example");
    const download = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Confirm and apply" }).click();
    expect((await download).suggestedFilename()).toBe("tibyan-account-details-2026-12-21.csv");
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(main.getByText("Export downloaded.")).toBeVisible();
  }
  for (const index of [0, 1]) await main.getByRole("checkbox").nth(index).check();
  await main.getByRole("button", { name: "Export", exact: true }).click();
  await run();

  await page.route("**/admin/users/*?scope=customers", (r) =>
    r.fulfill({ json: { user: { ...parents[0], children: 1, joinedAt: "2026-01-01" } } }),
  );
  await main.getByRole("button", { name: /View details parent0/ }).click();
  await main.getByRole("button", { name: "Export", exact: true }).click();
  await dialog.getByRole("radio", { name: /Activity log/ }).check();
  await run();
  const rest = { reason: "family_request", password: "example", confirmationId: "context" };
  expect(sent).toEqual([
    { ids: [parents[0]!.id, parents[1]!.id], content: "details", ...rest },
    { ids: [parents[0]!.id], content: "activity", ...rest },
  ]);
});
test("staff setup excludes parent and child, and surfaces email delivery failure", async ({
  page,
}) => {
  await page.route("**/api/v1/admin/users", (route) =>
    route.fulfill({ status: 201, json: { codeSent: false } }),
  );
  await page.getByRole("link", { name: "Staff", exact: true }).click();
  await page.getByRole("button", { name: "Create staff user" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("option")).toHaveCount(4);
  await dialog.getByLabel("Name").fill("Example");
  await dialog.getByLabel("Email").fill("example@example.org");
  await dialog.getByRole("combobox").selectOption("reviewer");
  await page.route("**/admin/reauthentication", (r) =>
    r.fulfill({ json: { confirmationId: "context", remainingMs: 300000 } }),
  );
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.locator("input[type=password]").fill("example");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText(/email couldn’t be sent/)).toBeVisible();
});
test("a pending staff member gets a new setup code, and nobody else can", async ({ page }) => {
  const [teacher, reviewer] = [{ ...users[1]!, status: "pending" }, users[2]!];
  await page.route(list, (r) => r.fulfill({ json: { ...data, users: [teacher, reviewer] } }));
  const invited: string[] = [];
  await page.route("**/admin/users/*/invite", (r) => {
    invited.push(new URL(r.request().url()).pathname.split("/").at(-2)!);
    return invited.length === 1
      ? r.fulfill({ json: { status: "success" } })
      : r.fulfill({ status: 429, json: { status: "fail" } });
  });
  const main = page.locator("main");
  await main.getByRole("link", { name: "Staff", exact: true }).click();
  const resend = main.getByRole("button", { name: "Resend setup code" });
  await main.getByRole("button", { name: "Active", exact: true }).click();
  await expect(resend).toHaveCount(0);
  await main.getByRole("button", { name: "Pending", exact: true }).click();
  await resend.click();
  await expect(main.getByText(/Setup code sent to/)).toContainText(teacher.email);
  await main.getByRole("button", { name: "Pending", exact: true }).click();
  await resend.click();
  await expect(main.getByText("Too many attempts. Try again later.")).toBeVisible();
  expect(invited).toEqual([teacher.id, teacher.id]);
});
test("a parent's details show their plan and last activity", async ({ page }) => {
  const main = page.locator("main");
  const [first, second] = parents;
  const plans = {
    [first!.id]: { type: "family", state: "trialing" },
    [second!.id]: { type: "free", state: null },
  };
  await page.route("**/admin/users/*?scope=customers", (route) => {
    const row = parents.find((u) => route.request().url().includes(u.id))!;
    return route.fulfill({
      json: { user: { ...row, plan: plans[row.id], children: 1, joinedAt: "2026-01-01" } },
    });
  });
  const value = (label: string) =>
    main
      .locator("dl > div")
      .filter({ has: page.getByText(label, { exact: true }) })
      .locator("dd");
  await main.getByRole("button", { name: /View details parent0/ }).click();
  await expect(value("Account type")).toHaveText("Family · Free trial");
  await expect(value("Children on this account")).toHaveText("1");
  await expect(value("Last active")).toContainText("Dec 20, 2026");
  await page.goBack();
  await main.getByRole("button", { name: /View details parent1/ }).click();
  await expect(value("Account type")).toHaveText("Free");
  await expect(value("Last active")).toHaveText("Unavailable");
});
test("Staff opens a teacher's profile and keeps the role filter in history", async ({ page }) => {
  const main = page.locator("main");
  await expect(main.getByRole("navigation", { name: "Users" }).getByRole("link")).toHaveCount(2);
  await page.route(list, (route) =>
    route.fulfill({ json: { ...data, users: [users[1]], total: 1, roleCounts: { teacher: 1 } } }),
  );
  await main.getByRole("link", { name: "Staff", exact: true }).click();
  const request = page.waitForRequest(
    (r) => r.url().includes("scope=staff") && r.url().includes("role=teacher"),
  );
  await main.getByRole("combobox", { name: "Role", exact: true }).selectOption("teacher");
  await request;
  const row = users[1]!;
  let offline = true;
  await page.route("**/admin/users/*?scope=staff", (route) =>
    offline
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({
          json: {
            user: {
              ...row,
              children: 2,
              upcomingGroups: 3,
              joinedAt: "2024-01-01",
              activity: [],
              profile: {
                subjects: ["arabic"],
                experiences: [],
                qualifications: [{ name: "Diploma", institution: "College", year: 2020 }],
              },
            },
          },
        }),
  );
  const details = main.getByRole("button", { name: /Details test1/ });
  await details.click();
  await expect(main.getByRole("button", { name: "Try again" })).toBeVisible();
  offline = false;
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(main.getByText("Diploma")).toBeVisible();
  await main.getByRole("button", { name: "Suspend", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Current and upcoming group sessions 3");
  await page.keyboard.press("Escape");
  await page.goBack();
  await expect(main.getByRole("combobox", { name: "Role", exact: true })).toHaveValue("teacher");
  await page.goForward();
  await expect(main.getByText("Diploma")).toBeVisible();
  await expect(main.locator('a[href*="assignments"]')).toHaveCount(0);
});
test("Staff uses exact roles, keeps owner grants unavailable and blocks assigned teachers", async ({
  page,
}) => {
  const staff = users.slice(1);
  await page.route(list, (route) =>
    route.fulfill({
      json: {
        ...data,
        accounts: 3,
        total: 3,
        users: staff,
        roleCounts: { teacher: 1, reviewer: 1, platform_admin: 1, content_admin: 0 },
      },
    }),
  );
  await page.route("**/admin/users/*?scope=staff", (route) =>
    route.fulfill({ json: { user: { ...users[1], children: 2, upcomingGroups: 1 } } }),
  );
  await page.getByRole("link", { name: "Staff", exact: true }).click();
  const main = page.locator("main");
  await expect(main.getByRole("table")).toHaveCount(1);
  await expect(main.getByText("Roles and permissions")).toHaveCount(0);
  // A platform admin's role is not changed here
  await expect(main.getByRole("combobox", { name: /Change role/ })).toHaveCount(2);
  await expect(main.getByRole("combobox", { name: /Change role test3/ })).toHaveCount(0);
  const select = main.getByRole("combobox", { name: /Change role test1/ });
  await select.selectOption("platform_admin");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Only the platform owner");
  await dialog.getByRole("button", { name: "Back" }).click();
  await select.selectOption("reviewer");
  await expect(dialog.getByRole("button", { name: "Review change" })).toBeDisabled();
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await expect(dialog).toContainText("End active assignments");
  await page.keyboard.press("Escape");
  await expect(main.getByRole("button", { name: "Assign role" })).toHaveCount(0);
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByRole("button", { name: "Dark mode" }).first().click();
  await page.getByRole("link", { name: "العربية" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(main.getByRole("heading", { name: "الموظفون", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const path of ["users/customers", "sessions", "support-flags"])
  test("the paging arrows of " + path + " follow the reading direction", async ({ page }) => {
    const paged = { total: 60, pages: 8, page: 1, items: [] };
    await page.route(list, (r) => r.fulfill({ json: { ...data, ...paged } }));
    await page.route("**/api/v1/admin/sessions?**", (r) =>
      r.fulfill({ json: { ...paged, filtered: 60, timeZone: "UTC" } }),
    );
    await page.route("**/api/v1/admin/support-flags?**", (r) =>
      r.fulfill({
        json: { ...paged, owners: [], counts: { all: 60, open: 60, in_progress: 0, resolved: 0 } },
      }),
    );
    for (const [locale, mirrored] of [
      ["en", false],
      ["ar", true],
    ] as const) {
      await page.goto("/" + locale + "/admin/" + path);
      const pages = page.locator("main nav").filter({ has: page.locator("[aria-current=page]") });
      const arrows = pages.last().locator("button svg");
      await expect(arrows).toHaveCount(2);
      for (const arrow of await arrows.all()) {
        // scale and rotate are the two ways these icons could turn
        const turn = await arrow.evaluate((icon) => {
          const { scale, rotate } = getComputedStyle(icon);
          return { mirrored: scale.startsWith("-1"), rotated: rotate !== "none" };
        });
        expect(turn).toEqual({ mirrored, rotated: false });
      }
    }
  });
