import { test, expect, type Page, type Route } from "@playwright/test";

// The reviewers' Placement test (docs/contracts/placement-items.md): the versions waiting for a
// review, approving one with a note, asking for changes to one they wrote, and the same pages
// right to left on a phone. The API answers are mocked with synthetic data; calls the test does
// not answer get a 404.

const REVIEWER = {
  token: "e2e-reviewer-token",
  user: { id: "e2e-reviewer-0001", role: "reviewer", name: "Sami" },
};

const BANDS = ["6-8", "9-11", "12-14"];

function version(overrides: Record<string, unknown> = {}) {
  return {
    id: "b00000000000000000000001",
    code: "AR-W-4",
    type: "question",
    version: 1,
    status: "in_review",
    track: "arabic",
    kind: "choice",
    step: "words",
    difficulty: "hard",
    ageBands: BANDS,
    ayat: [],
    body: {
      track: "arabic",
      kind: "choice",
      step: "words",
      difficulty: "hard",
      ageBands: BANDS,
      prompt: { ar: "اجمع الحروف", en: "Join the letters" },
      text: "ق ل م",
      choices: [
        { id: "a", ar: "قلم", en: "قلم" },
        { id: "b", ar: "علم", en: "علم" },
      ],
      answer: "a",
    },
    rootId: "b00000000000000000000001",
    previousVersion: null,
    approval: null,
    signOff: null,
    rejection: null,
    createdBy: { id: "e2e-content-0001", name: "Huda" },
    updatedBy: { id: "e2e-content-0001", name: "Huda" },
    publishedBy: null,
    createdAt: "2026-12-22T08:00:00.000Z",
    updatedAt: "2026-12-22T08:00:00.000Z",
    submittedAt: "2026-12-22T08:30:00.000Z",
    publishedAt: null,
    archivedAt: null,
    ...overrides,
  };
}

const HUDAS = version();
const MINE = version({
  id: "b00000000000000000000002",
  rootId: "b00000000000000000000002",
  code: "AR-W-5",
  createdBy: { id: REVIEWER.user.id, name: "Sami" },
  updatedBy: { id: REVIEWER.user.id, name: "Sami" },
});
const row = (item: ReturnType<typeof version>) => ({
  ...item,
  published: null,
  working: { id: item.id, version: 1, status: item.status },
});

// Published ones for "In the test", with the reviewer's switch (Mousa, 2026-12-27)
const liveRow = (code: string, id: string, active: boolean) => ({
  ...version({ id, rootId: id, code, status: "published" }),
  published: { id, version: 1 },
  working: null,
  active,
});
const LIVE = [
  liveRow("AR-W-1", "b00000000000000000000011", true),
  liveRow("AR-W-3", "b00000000000000000000013", true),
];

type Seen = { method: string; path: string; body: unknown };

async function signIn(page: Page, seen: Seen[]) {
  await page.route("**/api/v1/**", (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const body = request.postData() ? (JSON.parse(request.postData()!) as unknown) : null;
    if (path.startsWith("/api/v1/placement-items")) seen.push({ method, path, body });
    const json = (data: unknown, status = 200) => route.fulfill({ status, json: data });

    if (path === "/api/v1/auth/login") return json({ status: "success", ...REVIEWER });
    if (path === "/api/v1/notifications") {
      return json({ status: "success", unread: 0, next: null, notifications: [] });
    }
    if (path === "/api/v1/content/review-dashboard") {
      return json({ status: "success", badges: { review: 0, reported: 0 } });
    }
    if (path === "/api/v1/placement-items/health") {
      return json({
        status: "success",
        release: {
          id: "r1",
          number: 1,
          reason: "seed",
          createdAt: "2026-12-22T08:00:00.000Z",
          items: 19,
        },
        problems: [],
        counts: { draft: 0, in_review: 2, approved: 0, rejected: 0, published: 19, archived: 0 },
      });
    }
    if (path === "/api/v1/placement-items" && url.searchParams.get("status") === "published") {
      return json({ status: "success", items: LIVE });
    }
    if (path === "/api/v1/placement-items") {
      return json({ status: "success", items: [row(HUDAS), row(MINE)] });
    }
    const [, , , , id = "", ...rest] = path.split("/");
    const item = id === MINE.id ? MINE : HUDAS;
    const action = rest.join("/");
    if (action === "active") {
      // The test cannot do without AR-W-1: too few words questions
      if (id === LIVE[0]!.id) {
        return json({ status: "fail", message: "Turning it off would break", problems: [] }, 409);
      }
      return json({ status: "success", item: { ...LIVE[1], active: false } });
    }
    if (action === "approve") {
      return json({
        status: "success",
        item: {
          ...item,
          status: "approved",
          approval: {
            by: { id: REVIEWER.user.id, name: "Sami" },
            at: "2026-12-22T10:00:00.000Z",
            note: "Good",
          },
        },
      });
    }
    if (action === "reject") {
      const notes = (body as { notes: string[] }).notes;
      return json({
        status: "success",
        item: {
          ...item,
          status: "rejected",
          rejection: { notes, by: null, at: "2026-12-22T10:00:00.000Z" },
        },
      });
    }
    if (action === "preview") {
      return json({
        status: "success",
        preview: [
          {
            code: item.code,
            kind: "choice",
            step: "words",
            prompt: { ar: "اجمع الحروف", en: "Join the letters" },
            text: "ق ل م",
            choices: [
              { id: "a", ar: "قلم", en: "قلم" },
              { id: "b", ar: "علم", en: "علم" },
            ],
          },
        ],
      });
    }
    if (action === "history") {
      return json({
        status: "success",
        events: [
          {
            id: "e1",
            action: "content.submitted",
            at: "2026-12-22T08:30:00.000Z",
            version: 1,
            by: { id: "e2e-content-0001", name: "Huda" },
            role: "content_admin",
            fields: [],
          },
        ],
        next: null,
      });
    }
    if (action === "versions") return json({ status: "success", versions: [item] });
    if (!action) return json({ status: "success", item });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-reviewer");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/review/);
}

test("approves a placement item with a note, from the reviewers' queue", async ({ page }) => {
  const seen: Seen[] = [];
  await signIn(page, seen);
  await page.goto("/en/review/placement");
  // The sidebar's row is the current page, with the two items that wait for a review
  const row = page.getByRole("link", { name: "Placement test" }).filter({ visible: true });
  await expect(row).toHaveAttribute("aria-current", "page");
  await expect(row).toContainText("2");

  await expect(page).toHaveURL(/\/en\/review\/placement$/);
  await expect(page.getByRole("heading", { name: "Placement test", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "In review" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(seen.some(({ path }) => path === "/api/v1/placement-items")).toBe(true);
  await page.getByRole("link", { name: "Review AR-W-4" }).click();

  await expect(page).toHaveURL(/\/en\/review\/placement\/detail$/);
  await expect(page.getByRole("heading", { name: "AR-W-4", level: 1 })).toBeVisible();
  // The item as written, read-only, and as the child sees it
  await expect(page.getByLabel("Question in English")).toHaveValue("Join the letters");
  await expect(page.getByLabel("Question in English")).toBeDisabled();
  await expect(
    page.getByRole("tabpanel").getByRole("heading", { name: "Join the letters" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "History" }).click();
  await expect(page.getByRole("tabpanel").getByText("Sent to review")).toBeVisible();

  await page.getByRole("button", { name: "Approve" }).click();
  const dialog = page.getByRole("dialog", { name: "Approve AR-W-4?" });
  await dialog.getByLabel("Note for the author (optional)").fill("Good");
  await dialog.getByRole("button", { name: "Approve" }).click();

  await expect(page.getByText("Approved.", { exact: true })).toBeVisible();
  const approve = seen.find(({ path }) => path.endsWith("/approve"));
  expect(approve?.body).toEqual({ note: "Good" });
  // Approved: it can be published now, by any reviewer
  await expect(page.getByRole("button", { name: "Publish" })).toBeVisible();
  await expect(page.getByText(/^Approved by Sami/)).toBeVisible();
});

test("asks for changes to an item the reviewer wrote, and cannot approve it", async ({ page }) => {
  const seen: Seen[] = [];
  await signIn(page, seen);
  await page.goto("/en/review/placement");
  await page.getByRole("link", { name: "Review AR-W-5" }).click();

  await expect(
    page.getByText("You wrote or edited this version, so another reviewer must approve it."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toBeDisabled();

  // Notes first: one for each line
  await page.getByRole("button", { name: "Ask for changes" }).click();
  await expect(page.getByText("Write what should change first.")).toBeVisible();
  await page
    .getByLabel("What should change? One note on each line.")
    .fill("Use a harder word\n\nAdd a choice");
  await page.getByRole("button", { name: "Ask for changes" }).click();
  const dialog = page.getByRole("dialog", { name: "Ask for changes to AR-W-5?" });
  await dialog.getByRole("button", { name: "Ask for changes" }).click();

  await expect(page.getByText("Sent back with your notes.")).toBeVisible();
  const reject = seen.find(({ path }) => path.endsWith("/reject"));
  expect(reject?.body).toEqual({ notes: ["Use a harder word", "Add a choice"] });
  expect(seen.some(({ path }) => path.endsWith("/approve"))).toBe(false);
});

test("reads right to left in Arabic on a phone", async ({ page }) => {
  const seen: Seen[] = [];
  await signIn(page, seen);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ar/review/placement");

  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "اختبار المستوى", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "قيد المراجعة" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("table")).toBeHidden();
  await page.getByRole("link", { name: "مراجعة AR-W-4" }).click();
  await expect(page.getByRole("heading", { name: "قرارك" })).toBeVisible();
  await expect(page.getByRole("button", { name: "موافقة" })).toBeEnabled();
});

test("turns a published item off from In the test, and never one the test needs", async ({
  page,
}) => {
  const seen: Seen[] = [];
  await signIn(page, seen);
  await page.goto("/en/review/placement");
  await page.getByRole("button", { name: "In the test" }).click();
  const off = page.getByRole("switch", { name: "Show “AR-W-3” to children" }).first();
  await expect(off).toHaveAttribute("aria-checked", "true");

  await off.click();
  const dialog = page.getByRole("dialog", { name: "Deactivate “AR-W-3”?" });
  await expect(dialog.getByText("Children won't get it in the placement test.")).toBeVisible();
  await dialog.getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByText("AR-W-3 is off. It stays published")).toBeVisible();
  expect(seen).toContainEqual({
    method: "PATCH",
    path: "/api/v1/placement-items/b00000000000000000000013/active",
    body: { active: false },
  });

  await page.getByRole("switch", { name: "Show “AR-W-1” to children" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByText("It can't be turned off")).toBeVisible();
});
