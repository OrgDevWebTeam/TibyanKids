import { test, expect, type Page, type Route } from "@playwright/test";

// The content admin's Placement test pages (docs/contracts/placement-items.md): the list with the
// bank's health, a new Quran question, and a publish the bank would not allow. The API
// answers are mocked with synthetic data; calls the test does not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

const SIGN_OFF = {
  by: "O-04 (religious reviewer)",
  method: "verbal, outside the app",
  recordedBy: "Ismail",
  date: "2026-12-22",
};

const BANDS = ["6-8", "9-11", "12-14"];

function version(overrides: Record<string, unknown> = {}) {
  return {
    id: "a00000000000000000000001",
    code: "QC-E-1",
    type: "question",
    version: 1,
    status: "published",
    track: "quran",
    kind: "choice",
    step: "quran_circle",
    difficulty: "easy",
    ageBands: BANDS,
    ayat: [{ surah: 114, ayah: 2 }],
    body: {
      track: "quran",
      kind: "choice",
      step: "quran_circle",
      difficulty: "easy",
      ageBands: BANDS,
      prompt: { ar: "أيُّ كلمةٍ موجودةٌ في هذه الآية؟", en: "Which word is in this ayah?" },
      ayah: { surah: 114, ayah: 2 },
      choices: [
        { id: "a", ar: "ٱلنَّارِ", en: "ٱلنَّارِ" },
        { id: "b", ar: "ٱلنَّاسِ", en: "ٱلنَّاسِ" },
      ],
      answer: "b",
    },
    rootId: "a00000000000000000000001",
    previousVersion: null,
    approval: null,
    signOff: SIGN_OFF,
    rejection: null,
    createdBy: null,
    updatedBy: null,
    publishedBy: null,
    createdAt: "2026-12-22T08:00:00.000Z",
    updatedAt: "2026-12-22T08:00:00.000Z",
    submittedAt: null,
    publishedAt: "2026-12-22T08:00:00.000Z",
    archivedAt: null,
    ...overrides,
  };
}

const SEEDED = { ...version(), published: { id: version().id, version: 1 }, working: null };
// A second published Quran question, turned off by a reviewer
const SECOND = {
  ...version({
    id: "a00000000000000000000002",
    rootId: "a00000000000000000000002",
    code: "QC-E-2",
    signOff: { ...SIGN_OFF, by: "O-07 (religious reviewer)" },
  }),
  published: { id: "a00000000000000000000002", version: 1 },
  working: null,
  active: false,
};
const WORD = {
  ...version({
    id: "a00000000000000000000002",
    rootId: "a00000000000000000000002",
    code: "AR-W-1",
    status: "approved",
    track: "arabic",
    step: "words",
    difficulty: "hard",
    ayat: [],
    signOff: null,
    approval: { by: { id: "r1", name: "Sami" }, at: "2026-12-22T09:00:00.000Z", note: null },
    body: {
      track: "arabic",
      kind: "choice",
      step: "words",
      difficulty: "hard",
      ageBands: BANDS,
      prompt: { ar: "اجمع الحروف", en: "Join the letters" },
      text: "ب ا ب",
      choices: [
        { id: "a", ar: "باب", en: "باب" },
        { id: "b", ar: "بيت", en: "بيت" },
      ],
      answer: "a",
    },
  }),
  published: null,
  working: { id: "a00000000000000000000002", version: 1, status: "approved" },
};

const AYAT = [
  {
    surah: 114,
    ayah: 1,
    surahName: { ar: "الناس", en: "An-Nas" },
    text: "قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ",
    words: [
      { position: 1, text: "قُلْ" },
      { position: 2, text: "أَعُوذُ" },
      { position: 3, text: "بِرَبِّ" },
      { position: 4, text: "ٱلنَّاسِ" },
    ],
    usedBy: [{ id: "x", code: "QC-H-2", type: "question", status: "published" }],
  },
  {
    surah: 114,
    ayah: 2,
    surahName: { ar: "الناس", en: "An-Nas" },
    text: "مَلِكِ ٱلنَّاسِ",
    words: [
      { position: 1, text: "مَلِكِ" },
      { position: 2, text: "ٱلنَّاسِ" },
    ],
    usedBy: [],
  },
];

const HEALTHY = {
  status: "success",
  release: {
    id: "r1",
    number: 3,
    reason: "publish",
    createdAt: "2026-12-22T09:00:00.000Z",
    items: 19,
  },
  problems: [],
  counts: { draft: 0, in_review: 1, approved: 1, rejected: 0, published: 19, archived: 0 },
};

const TOO_FEW = {
  code: "too_few",
  field: null,
  track: "arabic",
  step: "words",
  ageBand: "6-8",
  need: 2,
  have: 1,
  message: "Ages 6-8 need at least 2 arabic words item(s), and have 1",
};

type Seen = { method: string; path: string; search: string; body: unknown };

/** Answers the placement items' routes; `seen` keeps what the page sent. */
async function mockApi(page: Page, seen: Seen[]) {
  let saves = 0;
  await page.route("**/api/v1/**", (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const body = request.postData() ? (JSON.parse(request.postData()!) as unknown) : null;
    if (path.startsWith("/api/v1/placement-items")) {
      seen.push({ method, path, search: url.search, body });
    }
    const json = (data: unknown, status = 200) => route.fulfill({ status, json: data });

    if (path === "/api/v1/auth/login") return json({ status: "success", ...CONTENT_ADMIN });
    if (path === "/api/v1/notifications") {
      return json({ status: "success", unread: 0, next: null, notifications: [] });
    }
    if (path === "/api/v1/placement-items" && method === "GET") {
      return json({ status: "success", items: [SEEDED, SECOND, WORD] });
    }
    if (path === "/api/v1/placement-items/order" && method === "PUT") {
      return json({ status: "success", ...(body as { codes: string[] }) });
    }
    if (path === "/api/v1/placement-items/health") return json(HEALTHY);
    if (path === "/api/v1/placement-items/ayat") return json({ status: "success", ayat: AYAT });
    if (path === "/api/v1/placement-items" && method === "POST") {
      // The first save is refused on one field, as the API does
      saves += 1;
      if (saves === 1) {
        return json(
          {
            status: "fail",
            message: "Invalid input",
            errors: [{ field: "body.choices.1.en", message: "Too short" }],
          },
          400,
        );
      }
      const sent = body as { code: string; body: Record<string, unknown> };
      return json(
        {
          status: "success",
          item: version({
            id: "a00000000000000000000009",
            rootId: "a00000000000000000000009",
            code: sent.code,
            status: "draft",
            signOff: null,
            body: sent.body,
            createdBy: { id: CONTENT_ADMIN.user.id, name: "Huda" },
          }),
        },
        201,
      );
    }
    const id = path.split("/")[4] ?? "";
    const one = id === WORD.id ? WORD : id === SEEDED.id ? SEEDED : null;
    const rest = path.split("/").slice(5).join("/");
    if (id === "a00000000000000000000009" && !rest) {
      return json({
        status: "success",
        item: version({
          id,
          rootId: id,
          code: "QC-E-9",
          status: "draft",
          signOff: null,
          createdBy: { id: CONTENT_ADMIN.user.id, name: "Huda" },
        }),
      });
    }
    if (rest === "preview") {
      return json({
        status: "success",
        preview: [
          {
            code: "QC-E-9",
            kind: "choice",
            step: "quran_circle",
            prompt: { ar: "أيُّ كلمةٍ في الآية؟", en: "Which word is in the ayah?" },
            ayah: {
              surah: 114,
              ayah: 2,
              surahName: { ar: "الناس", en: "An-Nas" },
              text: "مَلِكِ ٱلنَّاسِ",
            },
            choices: [
              { id: "a", ar: "مَلِكِ", en: "مَلِكِ" },
              { id: "b", ar: "رَبِّ", en: "Lord" },
            ],
          },
        ],
      });
    }
    if (rest === "history") return json({ status: "success", events: [], next: null });
    if (rest === "versions") return json({ status: "success", versions: one ? [one] : [] });
    if (rest === "problems") {
      return json({ status: "success", submit: [], publish: [TOO_FEW], archive: [] });
    }
    if (one && !rest) return json({ status: "success", item: one });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
}

async function signIn(page: Page, seen: Seen[]) {
  await mockApi(page, seen);
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
}

test("lists the placement items with the bank's health and filters them", async ({ page }) => {
  const seen: Seen[] = [];
  await signIn(page, seen);
  const nav = page.getByRole("navigation", { name: "Content pages" }).first();
  await nav.getByRole("link", { name: "Placement test" }).click();

  await expect(page).toHaveURL(/\/en\/admin\/placement$/);
  await expect(page.getByRole("heading", { name: "Placement test", level: 1 })).toBeVisible();
  await expect(page.getByText("The placement test can run")).toBeVisible();
  await expect(page.getByText("Children get release 3 of the bank: 19 items.")).toBeVisible();

  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(4);
  // The seed's approval was given outside the app, by O-04
  await expect(table.getByText("Approved by O-04 (outside the app)")).toBeVisible();
  await expect(table.getByText("Approved by Sami")).toBeVisible();
  await expect(table.getByText("Quran: a question about an ayah")).toHaveCount(2);

  await page.getByLabel("Status").selectOption("approved");
  await expect(page).toHaveURL(/status=approved/);
  await expect.poll(() => seen.some(({ search }) => search === "?status=approved")).toBe(true);
  await page.getByLabel("Search by code").fill("qc");
  await expect(page).toHaveURL(/q=qc/);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/placement$/);
});

test("writes a new Quran question, with the API's errors on its fields", async ({ page }) => {
  const seen: Seen[] = [];
  await signIn(page, seen);
  await page.goto("/en/admin/placement");
  await page.getByRole("button", { name: "New item" }).click();
  const dialog = page.getByRole("dialog", { name: "What do you want to add?" });
  await dialog.getByLabel("Quran: a question about an ayah").check();
  await dialog.getByRole("button", { name: "New item" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/placement\/new$/);

  // Nothing written: every missing field is marked, and nothing is sent
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Fill in the marked fields first.").first()).toBeVisible();
  expect(seen.filter(({ method }) => method === "POST")).toHaveLength(0);

  await page.getByLabel("Code").fill("qc-e-9");
  await expect(page.getByLabel("Code")).toHaveValue("QC-E-9");
  await page.getByLabel("Question in Arabic").fill("أيُّ كلمةٍ في الآية؟");
  await page.getByLabel("Question in English").fill("Which word is in the ayah?");
  await page.getByLabel("Ayah").selectOption("114:1");
  // An ayah another item uses is shown as such
  await expect(page.getByText("Already used by QC-H-2")).toBeVisible();
  await page.getByLabel("Ayah").selectOption("114:2");
  await expect(page.getByText("Already used by QC-H-2")).toBeHidden();
  // A word of the ayah becomes the right answer
  await page.getByRole("button", { name: "Make “مَلِكِ” the right answer" }).click();
  await expect(page.getByLabel("Choice 1 in Arabic")).toHaveValue("مَلِكِ");
  await expect(page.getByRole("radio", { name: "Right answer" }).first()).toBeChecked();
  await page.getByLabel("Choice 1 in English").fill("مَلِكِ");
  await page.getByRole("button", { name: "Remove choice 4" }).click();
  await page.getByRole("button", { name: "Remove choice 3" }).click();
  await page.getByLabel("Choice 2 in Arabic").fill("رَبِّ");
  await page.getByLabel("Choice 2 in English").fill("L");

  await page.getByRole("button", { name: "Save" }).click();
  // The API refused one field: its message is on that field
  await expect(page.getByText("Too short")).toBeVisible();
  await page.getByLabel("Choice 2 in English").fill("Lord");
  await page.getByRole("button", { name: "Save" }).click();

  const posts = seen.filter(({ method }) => method === "POST");
  expect(posts).toHaveLength(2);
  expect(posts[1]!.body).toEqual({
    type: "question",
    code: "QC-E-9",
    body: {
      track: "quran",
      kind: "choice",
      step: "quran_circle",
      difficulty: "easy",
      ageBands: BANDS,
      prompt: { ar: "أيُّ كلمةٍ في الآية؟", en: "Which word is in the ayah?" },
      ayah: { surah: 114, ayah: 2 },
      choices: [
        { id: "a", ar: "مَلِكِ", en: "مَلِكِ" },
        { id: "b", ar: "رَبِّ", en: "Lord" },
      ],
      answer: "a",
    },
  });

  // Saved: the draft opens, with its preview as the child sees it
  await expect(page).toHaveURL(/\/en\/admin\/placement\/edit$/);
  await expect(page.getByRole("heading", { name: "QC-E-9", level: 1 })).toBeVisible();
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to review" })).toBeVisible();
  const preview = page.getByRole("tabpanel");
  await expect(preview.getByRole("heading", { name: "Which word is in the ayah?" })).toBeVisible();
  await expect(preview.getByText("Lord")).toBeVisible();
  await page.getByRole("button", { name: "العربية" }).click();
  await expect(preview.getByRole("heading", { name: "أيُّ كلمةٍ في الآية؟" })).toBeVisible();
  await expect(preview.getByText("Lord")).toBeHidden();
});

test("does not publish what would break the test", async ({ page }) => {
  const seen: Seen[] = [];
  await signIn(page, seen);
  await page.goto("/en/admin/placement");
  await page.getByRole("link", { name: "Open AR-W-1" }).first().click();
  await expect(page.getByRole("heading", { name: "AR-W-1", level: 1 })).toBeVisible();
  // An approved version is read-only until it is taken back
  await expect(page.getByText("Take it back from the review to change it.")).toBeVisible();
  await expect(page.getByLabel("Question in English")).toBeDisabled();

  await page.getByRole("button", { name: "Publish" }).click();
  const dialog = page.getByRole("dialog", { name: "Publish AR-W-1?" });
  await expect(
    dialog.getByText("Ages 6–8 need at least 2 word questions, and have 1"),
  ).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Publish" })).toBeDisabled();
  expect(seen.some(({ path }) => path.endsWith("/publish"))).toBe(false);
});

test("reads right to left in Arabic, as cards on a phone", async ({ page }) => {
  const seen: Seen[] = [];
  await signIn(page, seen);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ar/admin/placement");

  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "اختبار المستوى", level: 1 })).toBeVisible();
  await expect(page.getByText("اختبار المستوى جاهز للعمل")).toBeVisible();
  await expect(page.getByRole("table")).toBeHidden();
  await expect(
    page.getByText(/^وافق عليه \u2068O-04\u2069 \(خارج التطبيق\)$/).filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "فتح QC-E-1" })).toBeVisible();
});

test("orders the published questions in the test, as on the Quran planet", async ({ page }) => {
  const seen: Seen[] = [];
  await signIn(page, seen);
  await page.goto("/en/admin/placement");
  await page.getByRole("button", { name: "Order in the test" }).click();
  await expect(page).toHaveURL(/view=order/);

  const list = page.getByRole("list", { name: "Quran · Quran questions · Easy" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list.getByText("Off for children")).toBeVisible();
  // Only what children may get: AR-W-1 is approved, not published
  await expect(page.getByText("AR-W-1")).toHaveCount(0);

  await list.getByRole("button", { name: "Move QC-E-2" }).click();
  await page.getByRole("menuitem", { name: "Move to first" }).click();
  await expect(page.getByText("Order saved")).toBeVisible();
  await expect(list.getByRole("listitem").first()).toContainText("QC-E-2");
  expect(seen).toContainEqual({
    method: "PUT",
    path: "/api/v1/placement-items/order",
    search: "",
    body: { codes: ["QC-E-2", "QC-E-1"] },
  });
  // The filters never get the page's own "view"
  expect(seen.some(({ search }) => search.includes("view"))).toBe(false);
});
