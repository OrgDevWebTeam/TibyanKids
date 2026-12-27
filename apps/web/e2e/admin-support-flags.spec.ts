import { expect, test, type Page } from "./test";
import { openSignedIn } from "./admin-session";

// Support flags with a mocked API: who may handle one is decided and tested in
// apps/api/tests/features/children/support-flags.test.js.
const self = "a".repeat(24);
const me = { id: self, name: "Rania Saleh" };
const other = { id: "b".repeat(24), name: "Omar Haddad" };
const at = "2026-12-17T09:00:00.000Z";
const parentId = "c".repeat(24);
const target = {
  type: "User",
  id: parentId,
  name: "Huda Khalil",
  role: "parent",
  status: "active",
};
type Person = { id: string; name: string } | null;
const flagOf = (owner: Person, more: object = {}) => ({
  id: "d".repeat(24),
  reference: "SF-1234",
  reason: "Check access",
  automatic: null as string | null,
  priority: "medium",
  status: "open",
  createdAt: at,
  owner,
  target,
  version: 3,
  description: "Private words",
  creator: other as Person,
  places: null as object | null,
  notes: [],
  history: [],
  resolution: null,
  ...more,
});
const shared = flagOf(null, {
  id: "e".repeat(24),
  reason: "Possible shared login",
  automatic: "shared_login",
  creator: null,
  places: [
    { country: "JO", timeZone: "Asia/Amman", at },
    { country: null, timeZone: "Europe/Berlin", at },
  ],
  history: [{ actor: null, at, status: "open", priority: "medium", owner: null }],
});

/** Opens the list. `flags` can change: the page reads it again after each change. */
async function openFlags(page: Page, flags: ReturnType<typeof flagOf>[], locale = "en") {
  const sent: { method: string; path: string; body: unknown }[] = [];
  await page.route("**/api/v1/**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/v1/admin/support-flags**", (r) => {
    const request = r.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET") {
      const body = request.postDataJSON() as { owner?: string };
      sent.push({ method: request.method(), path: pathname.split("support-flags")[1], body });
      if (body.owner === self) flags[0] = { ...flags[0], owner: me };
      return r.fulfill({ status: 200, json: { status: "success", flag: {}, flags: [{}] } });
    }
    const flag = flags.find((each) => pathname.endsWith(each.id));
    return r.fulfill({
      json: flag
        ? { flag, owners: [other, me], events: [] }
        : {
            items: flags,
            owners: [other, me],
            total: flags.length,
            pages: 1,
            counts: { all: flags.length, open: flags.length, in_progress: 0, resolved: 0 },
          },
    });
  });
  await openSignedIn(page, `/${locale}/admin/support-flags`, self, "platform_admin");
  return sent;
}

test("lists admins by name only, and opens the user and the flag", async ({ page }) => {
  await openFlags(page, [flagOf(other)]);
  const main = page.locator("main");
  await expect(main.getByRole("combobox", { name: "Owner" }).locator("option")).toHaveText([
    "Anyone",
    "Unassigned",
    "Omar Haddad",
    "Rania Saleh",
  ]);
  const row = main.getByRole("row", { name: /Check access/ });
  await expect(row.getByRole("button", { name: "Details Check access" })).toHaveText("Details");
  await expect(row).toContainText("Omar Haddad");

  await page.route("**/api/v1/admin/users/" + parentId + "?**", (r) =>
    r.fulfill({
      json: {
        user: { ...target, email: "huda@example.org", children: 1, joinedAt: at, flags: [] },
      },
    }),
  );
  await row.getByRole("link", { name: "Huda Khalil" }).click();
  await expect(page).toHaveURL(/admin\/users\/customers$/);
  await expect(main.getByText("huda@example.org").first()).toBeVisible();
});

test("a new flag is about an account, never a child", async ({ page }) => {
  const sent = await openFlags(page, [flagOf(other)]);
  await page.route("**/api/v1/admin/users?limit=10&search=**", (r) =>
    r.fulfill({
      json: {
        users: [
          { ...target, email: "huda@example.org" },
          { id: "f".repeat(24), name: "Mona", email: "mona@example.org", role: "teacher" },
        ],
      },
    }),
  );
  await page.locator("main").getByRole("button", { name: "Add flag" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/child/i)).toHaveCount(0);
  await dialog.getByRole("searchbox").fill("mo");
  await expect(dialog.getByRole("button", { name: /Huda Khalil.*Parent.*huda@/ })).toBeVisible();
  await dialog.getByRole("button", { name: /Mona.*Teacher.*mona@/ }).click();
  await dialog.getByLabel("Reason").fill("Late");
  await dialog.getByLabel("Description").fill("Late twice");
  await dialog.getByLabel("Priority").selectOption("low");
  await dialog.getByLabel("Owner").selectOption({ label: "Rania Saleh" });
  await dialog.getByRole("button", { name: "Create flag" }).click();
  await expect(dialog).toHaveCount(0);
  expect(sent).toEqual([
    {
      method: "POST",
      path: "",
      body: {
        targetType: "User",
        targetIds: ["f".repeat(24)],
        reason: "Late",
        description: "Late twice",
        priority: "low",
        owner: self,
      },
    },
  ]);
});

test("another admin's flag can only be read", async ({ page }) => {
  await openFlags(page, [flagOf(other)]);
  const main = page.locator("main");
  await main.getByRole("button", { name: "Details Check access" }).click();
  await expect(main.getByText("Handled by Omar Haddad")).toBeVisible();
  await expect(main.getByText("Private words")).toBeVisible();
  await expect(main.locator("form")).toHaveCount(0);
  for (const name of ["Resolve with a note", "Suspend account", "Assign to me", "Save changes"])
    await expect(main.getByRole("button", { name })).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Recover account" })).toHaveCount(0);
});

test("a flag raised for a shared login is explained, and is taken before it is handled", async ({
  page,
}) => {
  const sent = await openFlags(page, [shared]);
  const main = page.locator("main");
  await expect(main.getByRole("row", { name: /Possible shared login/ })).toContainText("Automatic");
  await main.getByRole("button", { name: "Details Possible shared login" }).click();
  await expect(main.getByText("Created by Automatic")).toBeVisible();
  await expect(main.getByText("Jordan")).toBeVisible();
  await expect(main.getByText("Country unknown")).toBeVisible();
  await expect(main.getByText(/This is a sign, not proof/)).toBeVisible();
  await expect(main.getByRole("button", { name: "Resolve with a note" })).toHaveCount(0);
  await expect(main.getByLabel("Or assign to another admin").locator("option")).toHaveText([
    "Select an admin",
    "Omar Haddad",
  ]);
  await main.getByRole("button", { name: "Assign to me" }).click();
  await expect(main.getByRole("button", { name: "Resolve with a note" })).toBeVisible();
  await expect(main.getByLabel("Add internal note")).toBeVisible();
  expect(sent.map((each) => [each.method, each.body])).toEqual([
    ["PATCH", { version: 3, owner: self }],
  ]);
});

test("fits a tablet in Arabic", async ({ page }) => {
  await openFlags(page, [shared, flagOf(other)], "ar");
  await page.setViewportSize({ width: 768, height: 1024 });
  const main = page.locator("main");
  await expect(main.getByRole("row", { name: /احتمال مشاركة الحساب/ })).toBeVisible();
  await main.getByRole("button", { name: "التفاصيل احتمال مشاركة الحساب" }).click();
  await expect(main.getByText("الأردن")).toBeVisible();
  await expect(main.getByRole("button", { name: "تعيينها لي" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
