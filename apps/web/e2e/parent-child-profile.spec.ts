import { test, expect, type Page } from "./test";

// The parent's dashboard home and Child Profile with synthetic data: the week's insight (BE-12),
// the child's photo or ready-made avatar (#168) and deleting a child (BE-13). The API answers are
// mocked, so no real child or picture is needed. Calls the test does not answer get a 404.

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

const ACCOUNT = {
  name: "Amina",
  email: "amina@example.test",
  country: null,
  locale: "en",
  joinedAt: "2026-10-01T09:00:00.000Z",
  passwordChangedAt: null,
  notifications: {
    dailyReminder: true,
    weeklyReport: true,
    teacherNotes: true,
    productNews: false,
  },
};

/** The parent's API, with two children and their photos; it keeps what was changed. */
async function mockParent(
  page: Page,
  {
    deleteStatus = 200,
    withPhoto = false,
    consent = "granted" as "granted" | "withdrawn" | "none",
    childConsentAt = undefined as string | undefined,
    /** The PIN the children have. null: from before it could be shown. */
    pin = "2580" as string | null,
  } = {},
) {
  const calls = {
    deleted: [] as unknown[],
    photos: 0,
    removed: 0,
    changes: [] as unknown[],
    added: [] as unknown[],
    pins: [] as unknown[],
    codes: 0,
    /** The code the API has now, and how long it still works. */
    qr: { number: 1, secondsLeft: 3600 },
    consents: [] as string[],
  };
  const pins: Record<string, string> = {};
  const photos = new Set<string>(withPhoto ? [LAYLA.id] : []);
  // Without consent, the children wait for it.
  const status = consent === "granted" ? "active" : "pending_consent";
  let kids: Record<string, unknown>[] = [LAYLA, YUSUF].map((kid) => ({ ...kid, status }));
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const method = request.method();
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });
    const missing = () => route.fulfill({ status: 404, json: { message: "Not found" } });

    if (path === "/api/v1/auth/login") return ok(PARENT);
    if (path === "/api/v1/children" && method === "POST") {
      const body = request.postDataJSON() as { name: string; avatarId?: string };
      calls.added.push(body);
      const { pin: firstPin } = body as { pin?: string };
      if (firstPin) pins["c00000000000000000000003"] = firstPin;
      const added = {
        ...child("c00000000000000000000003", body.name, "2019-03-01"),
        gender: undefined,
        avatarId: body.avatarId ?? null,
        hasPin: true,
        status,
      };
      kids = [...kids, added];
      return ok({ child: added });
    }
    if (path === "/api/v1/children") return ok({ children: kids });
    if (path === "/api/v1/families/me") return ok({ account: { ...ACCOUNT, childConsentAt } });
    if (path === "/api/v1/consents" && method === "POST") {
      const { childId } = request.postDataJSON() as { childId: string };
      calls.consents.push(childId);
      kids = kids.map((kid) => (kid.id === childId ? { ...kid, status: "active" } : kid));
      return ok();
    }
    if (path.startsWith("/api/v1/consents/"))
      return ok({
        consents:
          consent === "none" ? [] : [{ status: consent, createdAt: "2026-11-01T09:00:00.000Z" }],
      });

    const [, id = "", rest = ""] = /^\/api\/v1\/children\/(\w+)(\/.*)?$/.exec(path) ?? [];
    if (rest === "/insights/weekly") return ok({ insight: INSIGHT });
    if (rest === "/growth") {
      const name = { en: "Asks before borrowing", ar: "يستأذن قبل الاستعارة" };
      return ok({
        domains: [{ domain: "character", nextGoal: { id: "g1", code: "c", name } }],
        recentEvidence: [],
      });
    }
    if (rest === "/child-login" && method === "POST") {
      calls.codes += 1;
      return ok({ code: `e2e-code-${calls.qr.number}`, secondsLeft: calls.qr.secondsLeft });
    }
    if (rest === "/pin" && method === "GET") {
      return ok({ hasPin: true, pin: pins[id] ?? pin });
    }
    if (rest === "/pin" && method === "PUT") {
      calls.pins.push({ id, body: request.postDataJSON() as unknown });
      pins[id] = (request.postDataJSON() as { pin: string }).pin;
      kids = kids.map((kid) => (kid.id === id ? { ...kid, hasPin: true } : kid));
      return ok({ hasPin: true });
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
    if (id && !rest && method === "PATCH") {
      const changes = request.postDataJSON() as Record<string, unknown>;
      calls.changes.push(changes);
      kids = kids.map((kid) => (kid.id === id ? { ...kid, ...changes } : kid));
      return ok({ child: kids.find((kid) => kid.id === id) });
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
  await expect(page).toHaveURL(/\/en\/dashboard\?child=c00000000000000000000001$/);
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
  await expect(page).toHaveURL(/\/en\/dashboard\/weekly\?child=c00000000000000000000001$/);
});

test("the account menu opens the parent's own profile", async ({ page }) => {
  await mockParent(page);
  await openDashboard(page);

  const menu = page.getByRole("button", { name: "Account menu" });
  await menu.click();
  await page.getByRole("banner").getByRole("link", { name: "Parent profile" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard\/parent-profile\?child=c00000000000000000000001$/);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});

test("saves the child's photo and shows it everywhere", async ({ page }) => {
  const calls = await mockParent(page);
  await openProfile(page);

  await page.getByRole("button", { name: "Add photo" }).click();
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
  await expect(page.getByRole("button", { name: "Change photo" })).toHaveCount(1);
  // The header's photo and the sidebar's.
  await expect(page.locator("main img[src^='blob:']")).toHaveCount(1);
  await expect(page.locator("aside img[src^='blob:']")).toHaveCount(1);
});

test("removes the child's photo only after asking", async ({ page }) => {
  const calls = await mockParent(page, { withPhoto: true });
  await openProfile(page);
  await expect(page.locator("main img[src^='blob:']")).toHaveCount(1);

  await page.getByRole("button", { name: "Change photo" }).click();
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
  await expect(page.getByRole("button", { name: "Add photo" })).toHaveCount(1);
});

test("an avatar replaces the photo, and a new photo the avatar", async ({ page }) => {
  const calls = await mockParent(page, { withPhoto: true });
  await openProfile(page);
  await expect(page.locator("main img[src^='blob:']")).toHaveCount(1);

  await page.getByRole("button", { name: "Change photo" }).click();
  const dialog = page.getByRole("dialog", { name: "Change photo" });
  // Layla is a girl: only the girls' avatars.
  await expect(dialog.getByRole("radio", { name: /^Girl avatar \d$/ })).toHaveCount(5);
  await expect(dialog.getByRole("radio", { name: /^Boy avatar/ })).toHaveCount(0);
  const save = dialog.getByRole("button", { name: "Save photo" });
  await expect(save).toBeDisabled();

  await dialog.getByRole("radio", { name: "Girl avatar 2" }).check();
  await expect(dialog).toContainText("Avatar chosen. Tap another to switch, or upload a photo.");
  await save.click();
  await expect(dialog).toBeHidden();
  expect(calls.changes).toEqual([{ avatarId: "girl-38" }]);
  // Whatever was saved last stays: the photo is deleted.
  expect(calls.removed).toBe(1);
  await expect(page.locator("main img[src^='blob:']")).toHaveCount(0);
  await expect(page.locator("main img[src*='girl-38']")).toHaveCount(1);
  await expect(page.locator("aside img[src*='girl-38']")).toHaveCount(1);

  await page.getByRole("button", { name: "Change photo" }).click();
  await expect(dialog.getByRole("radio", { name: "Girl avatar 2" })).toBeChecked();
  await dialog
    .locator("input[type=file]")
    .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: PNG });
  await expect(dialog.getByRole("radio", { name: "Girl avatar 2" })).not.toBeChecked();
  await save.click();
  await expect(dialog).toBeHidden();
  expect(calls.photos).toBe(1);
  expect(calls.changes).toEqual([{ avatarId: "girl-38" }, { avatarId: null }]);
  await expect(page.locator("main img[src^='blob:']")).toHaveCount(1);
  await expect(page.locator("main img[src*='girl-38']")).toHaveCount(0);
});

test("removing the picture also clears the avatar", async ({ page }) => {
  const calls = await mockParent(page);
  await openProfile(page);
  await page.getByRole("button", { name: "Add photo" }).click();
  const dialog = page.getByRole("dialog", { name: "Add photo" });
  await dialog.getByRole("radio", { name: "Girl avatar 3" }).check();
  await dialog.getByRole("button", { name: "Save photo" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("main img[src*='girl-17']")).toHaveCount(1);

  await page.getByRole("button", { name: "Change photo" }).click();
  const changing = page.getByRole("dialog");
  await changing.getByRole("button", { name: "Remove picture" }).click();
  await changing.getByRole("button", { name: "Remove picture" }).click();
  await expect(changing).toBeHidden();
  expect(calls.changes).toEqual([{ avatarId: "girl-17" }, { avatarId: null }]);
  await expect(page.locator("main img")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add photo" })).toHaveCount(1);
});

/** Add Child's second step: the PIN, typed twice, then Add child (2026-12-30). */
async function finishWithPin(page: Page, pin = "1111") {
  await page.getByRole("button", { name: "Next: create a PIN" }).click();
  await page.getByLabel("4-digit PIN").fill(pin);
  await page.getByLabel("Type the PIN again").fill(pin);
  await page.getByRole("button", { name: "Add child" }).click();
}

test("Add Child offers every avatar and sends the one chosen", async ({ page }) => {
  const calls = await mockParent(page);
  await openDashboard(page);
  await page.locator("aside").getByRole("link", { name: "Add child" }).click();
  const field = page.getByRole("group", { name: "Photo" });
  await expect(field).toContainText("Upload a photo or pick any avatar");
  await expect(field.getByRole("button", { name: "Upload photo" })).toBeVisible();
  await expect(field.getByRole("radio", { name: /^Girl avatar/ })).toHaveCount(5);
  await expect(field.getByRole("radio", { name: /^Boy avatar/ })).toHaveCount(5);

  await field.getByRole("radio", { name: "Boy avatar 1" }).check();
  await page.locator("#child-name").fill("Omar");
  await page.locator("#child-birth").fill("2019-03-01");
  await finishWithPin(page);
  await expect(page).toHaveURL(/\/en\/dashboard\/profile\?child=c00000000000000000000003$/);
  expect(calls.added).toEqual([expect.objectContaining({ name: "Omar", avatarId: "boy-11" })]);
  await expect(page.locator("aside img[src*='boy-11']")).toHaveCount(1);
});

test("a child just added opens on their profile with the PIN from Add child", async ({ page }) => {
  const calls = await mockParent(page);
  await openDashboard(page);
  await page.locator("aside").getByRole("link", { name: "Add child" }).click();
  await page.locator("#child-name").fill("Omar");
  await page.locator("#child-birth").fill("2019-03-01");
  await finishWithPin(page);

  await expect(page.getByRole("heading", { level: 1, name: "Omar" })).toBeVisible();
  expect(calls.added).toEqual([expect.objectContaining({ name: "Omar", pin: "1111" })]);
  // Saved with the child: no second call, and the parent sees the PIN itself
  expect(calls.pins).toEqual([]);
  const pinCard = page.getByRole("region", { name: "Child PIN" });
  await expect(pinCard.getByText("1111", { exact: true })).toBeVisible();
  await expect(pinCard.getByRole("button", { name: "Change PIN" })).toBeVisible();

  // Another child's PIN is their own.
  await page.getByRole("complementary").getByRole("button", { name: /Yusuf/ }).click();
  await expect(page.getByRole("button", { name: "Change PIN" })).toBeVisible();
  await expect(pinCard.getByText("2580", { exact: true })).toBeVisible();
});

test("the header shows the nickname, and its row stays when there is none", async ({ page }) => {
  await mockParent(page);
  await openProfile(page);
  const row = page.locator("dl > div").filter({ hasText: "Nickname" });
  await expect(row).toBeVisible();
  await expect(row.locator("dd")).toHaveText("");

  await page.getByRole("button", { name: "Edit profile information" }).click();
  await page.getByRole("textbox", { name: "Nickname" }).fill("Lulu");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lulu" })).toBeVisible();
  await expect(row.locator("dd")).toHaveText("Lulu");
});

test("shows the sign-in QR, the same one as the pop-up", async ({ page }) => {
  const calls = await mockParent(page);
  await openProfile(page);
  const card = page.getByRole("region", { name: "Sign-in QR code" });
  const drawn = card.getByRole("img", { name: /Layla/ }).locator("path");
  await expect(drawn).toBeVisible();
  await expect(card).toContainText("A new code appears every hour and after each use.");
  const before = (await drawn.getAttribute("d")) ?? "";
  // Dark on white; on the dark theme light on the page's colour, whatever the device's own theme
  const box = card.locator("div", { has: page.getByRole("img", { name: /Layla/ }) });
  await expect(box).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(drawn).toHaveCSS("fill", "rgb(26, 18, 56)");
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(box).toHaveCSS("background-color", "rgb(18, 12, 43)");
  await expect(drawn).toHaveCSS("fill", "rgb(243, 240, 255)");
  expect(calls.codes).toBe(1);

  await page.getByRole("button", { name: "QR code", exact: true }).click();
  const popup = page.getByRole("dialog", { name: "Sign-in QR code" });
  const inPopup = popup.getByRole("img", { name: /Layla/ }).locator("path");
  await expect(inPopup).toBeVisible();
  await expect(inPopup).toHaveAttribute("d", before);
  await expect(popup.getByText(/New code in (01:00:00|00:59:)/)).toBeVisible();

  // The child scans it: the API has a new code, and both places show it by themselves
  calls.qr.number += 1;
  await expect(inPopup).not.toHaveAttribute("d", before, { timeout: 15_000 });
  const after = (await inPopup.getAttribute("d")) ?? "";
  await popup.getByRole("button", { name: "Close" }).click();
  await expect(drawn).toHaveAttribute("d", after);
});

test("the sign-in QR is a new one when its hour is over", async ({ page }) => {
  const calls = await mockParent(page);
  calls.qr.secondsLeft = 3;
  await openProfile(page);
  const drawn = page
    .getByRole("region", { name: "Sign-in QR code" })
    .getByRole("img", { name: /Layla/ })
    .locator("path");
  const before = (await drawn.getAttribute("d")) ?? "";
  Object.assign(calls.qr, { number: 2, secondsLeft: 3600 });
  // Well before the page would ask by itself
  await expect(drawn).not.toHaveAttribute("d", before, { timeout: 6_000 });
});

test("a PIN from before it could be shown says how to see it", async ({ page }) => {
  await mockParent(page, { pin: null });
  await openProfile(page);
  const card = page.getByRole("region", { name: "Child PIN" });
  await expect(card.getByLabel("A PIN is set")).toBeVisible();
  await expect(card).toContainText("This PIN was set before we could show it.");
});

test("without the family's consent, the QR card asks for it", async ({ page }) => {
  const calls = await mockParent(page, { consent: "withdrawn" });
  await openProfile(page);
  const card = page.getByRole("region", { name: "Sign-in QR code" });
  await expect(card).toContainText("The code appears once the privacy policy is accepted.");
  expect(calls.codes).toBe(0);
});

test("Add Child offers only the avatars of the chosen gender", async ({ page }) => {
  const calls = await mockParent(page);
  await openDashboard(page);
  await page.locator("aside").getByRole("link", { name: "Add child" }).click();
  const field = page.getByRole("group", { name: "Photo" });
  const gender = page.getByRole("group", { name: "Gender" });
  await field.getByRole("radio", { name: "Boy avatar 2" }).check();

  // A girl: only the girls' avatars, and the boy's avatar is let go.
  await gender.getByText("Female").click();
  await expect(field.getByRole("radio", { name: /^Girl avatar/ })).toHaveCount(5);
  await expect(field.getByRole("radio", { name: /^Boy avatar/ })).toHaveCount(0);
  await expect(field.getByRole("radio", { checked: true })).toHaveCount(0);

  // A boy: only the boys' avatars, and one of them is kept when the gender is picked again.
  await gender.getByText("Male", { exact: true }).click();
  await expect(field.getByRole("radio", { name: /^Boy avatar/ })).toHaveCount(5);
  await expect(field.getByRole("radio", { name: /^Girl avatar/ })).toHaveCount(0);
  await field.getByRole("radio", { name: "Boy avatar 3" }).check();
  await gender.getByText("Male", { exact: true }).click();
  await expect(field.getByRole("radio", { name: "Boy avatar 3" })).toBeChecked();

  await page.locator("#child-name").fill("Omar");
  await page.locator("#child-birth").fill("2019-03-01");
  await finishWithPin(page);
  await expect(page).toHaveURL(/\/en\/dashboard\/profile\?child=c00000000000000000000003$/);
  expect(calls.added).toEqual([
    expect.objectContaining({ name: "Omar", gender: "male", avatarId: "boy-18" }),
  ]);
});

test("without the family's consent, Add Child offers only the avatars", async ({ page }) => {
  await mockParent(page, { consent: "withdrawn" });
  await openDashboard(page);
  await page.locator("aside").getByRole("link", { name: "Add child" }).click();
  const field = page.getByRole("group", { name: "Photo" });
  await expect(field).toContainText(
    "Photo upload is off because the privacy policy wasn’t accepted. Pick an avatar instead.",
  );
  await expect(field.getByRole("button", { name: "Upload photo" })).toHaveCount(0);
  await expect(field.getByRole("radio")).toHaveCount(10);
});

test("closes the photo with its x", async ({ page }) => {
  await mockParent(page);
  await openProfile(page);
  await page.getByRole("button", { name: "Add photo" }).click();
  const dialog = page.getByRole("dialog", { name: "Add photo" });
  // No photo yet: nothing to remove.
  await expect(dialog.getByRole("button", { name: "Remove picture" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

test("deletes a child only after their name and the tick", async ({ page }) => {
  const calls = await mockParent(page);
  await openProfile(page);

  await page.getByRole("button", { name: "Remove child" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: /^Remove .*Layla/ });
  await expect(confirm).toBeDisabled();

  const name = dialog.getByRole("textbox");
  await name.fill("Yusuf");
  await dialog.getByRole("checkbox", { name: "I understand this can’t be undone" }).check();
  await expect(confirm).toBeDisabled();
  await name.fill("LAYLA");
  await confirm.click();

  await expect(page).toHaveURL(/\/en\/dashboard\?child=c00000000000000000000002$/);
  await expect(page.getByRole("complementary").getByText("Yusuf")).toBeVisible();
  await expect(page.getByText("Layla")).toHaveCount(0);
  expect(calls.deleted).toEqual([{ id: LAYLA.id, body: { confirmName: "Layla" } }]);
});

test("keeps the profile when the parent changes their mind, or the API fails", async ({ page }) => {
  const calls = await mockParent(page, { deleteStatus: 503 });
  await openProfile(page);

  const open = page.getByRole("button", { name: "Remove child" });
  const dialog = page.getByRole("dialog");
  await open.click();
  await dialog.getByRole("button", { name: /^Keep .*Layla/ }).click();
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  expect(calls.deleted).toEqual([]);

  await open.click();
  await dialog.getByRole("textbox").fill("layla");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: /^Remove .*Layla/ }).click();
  await expect(dialog.getByText("We could not remove your child")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Layla" })).toBeAttached();
});

test("names the chosen child in the address, so a reload and Back keep them", async ({ page }) => {
  await mockParent(page);
  await openDashboard(page);
  await expect(page.getByRole("region", { name: "Layla" })).toBeVisible();

  await page.getByRole("complementary").getByRole("button", { name: /Yusuf/ }).click();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${YUSUF.id}$`));
  await expect(page.getByRole("region", { name: "Yusuf" })).toBeVisible();

  // The tabs keep the child.
  await page.getByRole("link", { name: "Child growth" }).click();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard/growth\\?child=${YUSUF.id}$`));
  await page.reload();
  await expect(page.getByRole("region", { name: "Yusuf" })).toBeVisible();

  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${LAYLA.id}$`));
  await expect(page.getByRole("region", { name: "Layla" })).toBeVisible();
});

test("an unknown child in the address opens the youngest", async ({ page }) => {
  await mockParent(page);
  await openDashboard(page);
  await page.goto("/en/dashboard?child=c00000000000000000000099");
  await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${LAYLA.id}$`));
  await expect(page.getByRole("region", { name: "Layla" })).toBeVisible();
});

test("an older family without consent is not stopped by a pop-up, and accepts on the terms", async ({
  page,
}) => {
  const calls = await mockParent(page, { consent: "none" });
  await openDashboard(page);
  await expect(page.getByRole("region", { name: "Layla" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("complementary").getByRole("link", { name: "Parent profile" }).click();
  await page.getByRole("link", { name: "Review and accept" }).click();
  await expect(page.getByRole("heading", { name: "Terms and Conditions", level: 1 })).toBeVisible();
  await expect(page.getByText("Not accepted")).toBeVisible();
  await page.getByRole("button", { name: "Accept the terms" }).click();
  await expect(page.getByRole("button", { name: "Accept the terms" })).toHaveCount(0);
  // Once each, also after the children are reloaded.
  await page.waitForLoadState("networkidle");
  expect(calls.consents).toEqual([LAYLA.id, YUSUF.id]);
});

test("the consent given at sign-up reaches a child without asking again", async ({ page }) => {
  const calls = await mockParent(page, {
    consent: "none",
    childConsentAt: "2026-12-20T08:00:00.000Z",
  });
  await openDashboard(page);
  await expect(page.getByRole("region", { name: "Layla" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => calls.consents).toEqual([LAYLA.id, YUSUF.id]);
});

test("the missing page's Back to home opens the dashboard when signed in", async ({ page }) => {
  await mockParent(page);
  await openDashboard(page);
  await page.goto("/en/does/not/exist");
  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${LAYLA.id}$`));
});
