import { test, expect, type Page } from "./test";

// Every child has a PIN (2026-12-30): it is a required step of Add child, a grown-up sets a new one
// after "Forgot your PIN?", and Back never shows the PIN screen or the sign-in page again. Synthetic
// data: the API answers are mocked, and calls the test does not answer get a 404.

const LAYLA = "c00000000000000000000001";
const NOOR = "c00000000000000000000002";

type Sent = { method: string; path: string; body: unknown };

const layla = {
  id: LAYLA,
  name: "Layla",
  gender: "female",
  dateOfBirth: "2019-05-01T00:00:00.000Z",
  ageBand: "6-8",
  status: "active",
  hasPin: true,
};

/**
 * The family's API: Layla and an empty day. `sent` keeps what was sent. Any password signs in until
 * `only.password` is set, as for the parent gate.
 */
async function mockFamily(page: Page, sent: Sent[], only: { password?: string } = {}) {
  const answers: Record<string, object> = {
    "/api/v1/children": { children: [layla] },
    [`/api/v1/consents/${LAYLA}`]: {
      consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }],
    },
    [`/api/v1/children/${LAYLA}/placement`]: { tracks: [] },
    "/api/v1/quran/ayat": { ayat: [] },
    [`/api/v1/children/${LAYLA}/today`]: {
      plan: { date: "2026-12-11", timeZone: "Asia/Amman", items: [] },
    },
  };
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const body = request.postData() ? (JSON.parse(request.postData()!) as unknown) : null;
    if (path.startsWith("/api/v1/children")) sent.push({ method, path, body });
    if (path === "/api/v1/auth/login") {
      if (only.password && (body as { password: string }).password !== only.password) {
        return route.fulfill({ status: 401, json: { message: "Invalid email or password" } });
      }
      return route.fulfill({
        json: {
          status: "success",
          token: "e2e-parent-token",
          user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
          family: { id: "f00000000000000000000001" },
        },
      });
    }
    if (path === "/api/v1/children" && method === "POST") {
      const made = body as { name: string; dateOfBirth: string };
      return route.fulfill({
        status: 201,
        json: {
          status: "success",
          child: { ...layla, id: NOOR, name: made.name, dateOfBirth: made.dateOfBirth },
        },
      });
    }
    if (path === `/api/v1/children/${LAYLA}/pin` && method === "PUT") {
      return route.fulfill({ json: { status: "success", hasPin: true } });
    }
    if (path === `/api/v1/children/${LAYLA}/pin/verify`) {
      return route.fulfill({
        status: 400,
        json: { status: "fail", error: "invalid_pin", message: "Wrong PIN", attemptsLeft: 4 },
      });
    }
    const answer = answers[path];
    if (answer) return route.fulfill({ json: { status: "success", ...answer } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  // Layla's pet is the cat on this device, so her day opens on the Space home.
  await page.addInitScript((child) => {
    localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
  }, LAYLA);
}

async function startSession(page: Page) {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard/);
}

test("Add child asks for the child's PIN, typed twice, and saves it with the child", async ({
  page,
}) => {
  const sent: Sent[] = [];
  await mockFamily(page, sent);
  await startSession(page);
  await page.goto("/en/dashboard/add-child");

  await expect(page.getByText("Step 1 of 2")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Noor");
  await page.getByLabel("Date of birth").fill("2018-04-02");
  await page.getByRole("button", { name: "Next: create a PIN" }).click();

  // Nothing is saved before the PIN
  await expect(page.getByRole("heading", { name: "Create a PIN for Noor" })).toBeVisible();
  await expect(page.getByText("Step 2 of 2")).toBeVisible();
  const pin = page.getByLabel("4-digit PIN");
  await expect(pin).toBeFocused();
  expect(sent.some(({ method }) => method === "POST")).toBe(false);

  // Not optional: there is no way on without 4 digits, the same twice
  await page.getByRole("button", { name: "Add child" }).click();
  await expect(page.getByText("Type 4 digits.")).toBeVisible();
  await pin.fill("2468");
  await page.getByLabel("Type the PIN again").fill("2486");
  await page.getByRole("button", { name: "Add child" }).click();
  await expect(page.getByText("The two PINs are not the same.")).toBeVisible();
  expect(sent.some(({ method }) => method === "POST")).toBe(false);

  // Back keeps the details as they were
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Noor");
  await page.getByRole("button", { name: "Next: create a PIN" }).click();

  await page.getByLabel("Type the PIN again").fill("2468");
  await page.getByRole("button", { name: "Add child" }).click();
  await expect
    .poll(() => sent.find(({ method }) => method === "POST")?.body)
    .toMatchObject({
      name: "Noor",
      dateOfBirth: "2018-04-02",
      pin: "2468",
    });
});

test("Forgot your PIN: a grown-up sets a new one, and the child's world opens", async ({
  page,
}) => {
  const sent: Sent[] = [];
  const only: { password?: string } = {};
  await mockFamily(page, sent, only);
  await startSession(page);
  only.password = "synthetic-right-1";
  await page
    .getByRole("link", { name: /Enter child interface/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/en\/child-pin$/);

  await page.getByRole("button", { name: "Forgot your PIN?" }).click();
  const gate = page.getByRole("dialog", { name: "Forgot the PIN?" });
  await expect(gate.getByText("to set a new PIN")).toBeVisible();
  await gate.getByLabel("Parent password", { exact: true }).fill("synthetic-wrong");
  await page.keyboard.press("Enter");
  await expect(gate.getByText("That password isn’t right. 4 tries left.")).toBeVisible();
  await gate.getByLabel("Parent password", { exact: true }).fill("synthetic-right-1");
  await gate.getByRole("button", { name: "Confirm" }).click();

  const fresh = page.getByRole("dialog", { name: "A new PIN for Layla" });
  await expect(fresh.getByLabel("4-digit PIN")).toBeFocused();
  await fresh.getByLabel("4-digit PIN").fill("1357");
  await fresh.getByLabel("Type the PIN again").fill("1357");
  await fresh.getByRole("button", { name: "Save and open" }).click();
  await expect(page).toHaveURL(/\/en\/today$/, { timeout: 20000 });
  expect(sent).toContainEqual({
    method: "PUT",
    path: `/api/v1/children/${LAYLA}/pin`,
    body: { pin: "1357" },
  });

  // Back asks for the parent's password, as Return to Dashboard does: Cancel stays on Today
  await page.goBack();
  const back = page.getByRole("dialog", { name: "Return to Dashboard" });
  await expect(back).toBeVisible();
  await expect(page).toHaveURL(/\/en\/today$/);
  await back.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Layla’s menu" })).toBeVisible();

  // With the password, Back opens the dashboard
  await page.goBack();
  await back.getByLabel("Parent password", { exact: true }).fill("synthetic-right-1");
  await back.getByRole("button", { name: "Confirm" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard/, { timeout: 20000 });
});

test("after signing in, Back shows neither the sign-in page nor the site before", async ({
  page,
}) => {
  const sent: Sent[] = [];
  await mockFamily(page, sent);
  // Another site first, as a search page would be
  await page.goto("about:blank");
  await page.goto("/en/sign-in");
  await page.getByLabel("Email").fill("amina@example.test");
  await page.getByLabel("Password", { exact: true }).fill("synthetic-right-1");
  await page.getByRole("button", { name: /^Log in$/ }).click();
  await expect(page).toHaveURL(/\/en\/dashboard/, { timeout: 20000 });

  await page.goBack();
  await expect(page).toHaveURL(/\/en\/dashboard/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Opened by hand, it sends a signed-in parent home
  await page.goto("/en/sign-in");
  await expect(page).toHaveURL(/\/en\/dashboard/);
});
