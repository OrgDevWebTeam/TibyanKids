import { test, expect, type Page } from "@playwright/test";

// The parent's dashboard home and Child Profile with synthetic data: the week's insight (BE-12),
// the child's photo and deleting a child (BE-13). The API answers are mocked, so no real child or
// picture is needed. Calls the test does not answer get a 404.

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const child = (id: string, name: string, dateOfBirth: string) => ({
  id,
  name,
  gender: "female",
  dateOfBirth: `${dateOfBirth}T00:00:00.000Z`,
  ageBand: "6-8",
  status: "active",
  hasPin: true,
});
const LAYLA = child("c00000000000000000000001", "Layla", "2019-05-01");
const YUSUF = child("c00000000000000000000002", "Yusuf", "2018-02-01");

/** A 1×1 PNG. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

const INSIGHT = {
  id: "w00000000000000000000001",
  from: "2026-11-30",
  to: "2026-12-06",
  evidenceStatus: "sufficient",
  progress: [{ en: "Completed activities: 6", ar: "الأنشطة المكتملة: 6" }],
  consistency: [],
  reinforcement: [],
  recommendedActions: [],
  message: null,
};

/** The parent's API, with two children and their photos; it keeps what was changed. */
async function mockParent(page: Page, { deleteStatus = 200, withPhoto = false } = {}) {
  const calls = { deleted: [] as unknown[], photos: 0, removed: 0 };
  const photos = new Set<string>(withPhoto ? [LAYLA.id] : []);
  let kids = [LAYLA, YUSUF];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const method = request.method();
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });
    const missing = () => route.fulfill({ status: 404, json: { message: "Not found" } });

    if (path === "/api/v1/auth/login") return ok(PARENT);
    if (path === "/api/v1/children") return ok({ children: kids });
    if (path.startsWith("/api/v1/consents/"))
      return ok({ consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }] });

    const [, id = "", rest = ""] = /^\/api\/v1\/children\/(\w+)(\/.*)?$/.exec(path) ?? [];
    if (rest === "/insights/weekly") return ok({ insight: INSIGHT });
    if (rest === "/growth") {
      const name = { en: "Asks before borrowing", ar: "يستأذن قبل الاستعارة" };
      return ok({
        domains: [{ domain: "character", nextGoal: { id: "g1", code: "c", name } }],
        recentEvidence: [],
      });
    }
    if (rest === "/photo" && method === "PUT") {
      calls.photos += 1;
      photos.add(id);
      return ok();
    }
    if (rest === "/photo" && method === "DELETE") {
      calls.removed += 1;
      photos.delete(id);
      return route.fulfill({ status: 204 });
    }
    if (rest === "/photo") {
      return photos.has(id) ? route.fulfill({ contentType: "image/png", body: PNG }) : missing();
    }
    if (id && !rest && method === "DELETE") {
      calls.deleted.push({ id, body: request.postDataJSON() as unknown });
      if (deleteStatus !== 200) return route.fulfill({ status: deleteStatus, json: {} });
      kids = kids.filter((kid) => kid.id !== id);
      return ok();
    }
    return missing();
  });
  return calls;
}

/** Signs the synthetic parent in, then opens the parent dashboard on Layla, the youngest. */
async function openDashboard(page: Page) {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  await page.getByRole("link", { name: "Parent dashboard" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard$/);
}

async function openProfile(page: Page) {
  await openDashboard(page);
  await page.getByRole("link", { name: "View child profile" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Layla" })).toBeVisible();
}

test("shows this week's insight and the next goals on the dashboard", async ({ page }) => {
  await mockParent(page);
  await openDashboard(page);

  const card = page.getByRole("article", { name: "This week’s insight" });
  await expect(card.getByText("30 Nov–6 Dec")).toBeVisible();
  await expect(card.getByText("Completed activities: 6")).toBeVisible();
  await expect(card.getByText("Asks before borrowing")).toBeVisible();
  await expect(page.getByText("Weekly review ready · 4 min")).toBeVisible();

  await card.getByRole("link", { name: "Review this week · 4 min" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard\/weekly$/);
});

test("the account menu opens the parent's own profile", async ({ page }) => {
  await mockParent(page);
  await openDashboard(page);

  const menu = page.getByRole("button", { name: "Account menu" });
  await menu.click();
  await page.getByRole("banner").getByRole("link", { name: "Parent profile" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard\/parent-profile$/);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});

test("saves the child's photo and shows it everywhere", async ({ page }) => {
  const calls = await mockParent(page);
  await openProfile(page);

  await page.getByRole("button", { name: "Add photo" }).last().click();
  const dialog = page.getByRole("dialog", { name: "Add photo" });
  const save = dialog.getByRole("button", { name: "Save photo" });
  await expect(save).toBeDisabled();

  const input = dialog.locator("input[type=file]");
  await input.setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from("no") });
  await expect(dialog.getByRole("alert")).toContainText("Choose a JPG or PNG photo");
  await expect(save).toBeDisabled();

  await input.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: PNG });
  await save.click();
  await expect(dialog).toBeHidden();
  expect(calls.photos).toBe(1);
  await expect(page.getByRole("button", { name: "Change photo" })).toHaveCount(2);
  // The header's photo and the sidebar's.
  await expect(page.locator("main img[src^='blob:']")).toHaveCount(1);
  await expect(page.locator("aside img[src^='blob:']")).toHaveCount(1);
});

test("removes the child's photo only after asking", async ({ page }) => {
  const calls = await mockParent(page, { withPhoto: true });
  await openProfile(page);
  await expect(page.locator("main img[src^='blob:']")).toHaveCount(1);

  await page.getByRole("button", { name: "Change photo" }).last().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Remove picture" }).click();
  await expect(
    dialog.getByRole("heading", { name: /^Remove .*Layla.*’s picture\?$/ }),
  ).toBeVisible();
  await expect(dialog).toContainText("Her profile will show her first initial instead.");

  // Keep picture goes back to the photo, and nothing is removed.
  await dialog.getByRole("button", { name: "Keep picture" }).click();
  await expect(dialog.getByRole("button", { name: "Save photo" })).toBeVisible();
  expect(calls.removed).toBe(0);

  await dialog.getByRole("button", { name: "Remove picture" }).click();
  await dialog.getByRole("button", { name: "Remove picture" }).click();
  await expect(dialog).toBeHidden();
  expect(calls.removed).toBe(1);
  await expect(page.locator("main img[src^='blob:']")).toHaveCount(0);
  await expect(page.locator("aside img[src^='blob:']")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add photo" })).toHaveCount(2);
});

test("closes the photo with its x", async ({ page }) => {
  await mockParent(page);
  await openProfile(page);
  await page.getByRole("button", { name: "Add photo" }).last().click();
  const dialog = page.getByRole("dialog", { name: "Add photo" });
  // No photo yet: nothing to remove.
  await expect(dialog.getByRole("button", { name: "Remove picture" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

test("deletes a child only after their name and the tick", async ({ page }) => {
  const calls = await mockParent(page);
  await openProfile(page);

  await page.getByRole("button", { name: "Delete profile" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Delete forever" });
  await expect(confirm).toBeDisabled();

  const name = dialog.getByRole("textbox");
  await name.fill("Yusuf");
  await dialog.getByRole("checkbox", { name: "I understand this can’t be undone" }).check();
  await expect(confirm).toBeDisabled();
  await name.fill("LAYLA");
  await confirm.click();

  await expect(page).toHaveURL(/\/en\/dashboard$/);
  await expect(page.getByRole("complementary").getByText("Yusuf")).toBeVisible();
  await expect(page.getByText("Layla")).toHaveCount(0);
  expect(calls.deleted).toEqual([{ id: LAYLA.id, body: { confirmName: "Layla" } }]);
});

test("keeps the profile when the parent changes their mind, or the API fails", async ({ page }) => {
  const calls = await mockParent(page, { deleteStatus: 503 });
  await openProfile(page);

  const open = page.getByRole("button", { name: "Delete profile" });
  const dialog = page.getByRole("dialog");
  await open.click();
  await dialog.getByRole("button", { name: "Keep profile" }).click();
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  expect(calls.deleted).toEqual([]);

  await open.click();
  await dialog.getByRole("textbox").fill("layla");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Delete forever" }).click();
  await expect(dialog.getByText("We could not delete this profile")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Layla" })).toBeAttached();
});
