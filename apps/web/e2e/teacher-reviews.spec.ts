import { test, expect, type Page } from "@playwright/test";

// The teacher's reviews, as in Ola's frames (Teacher dashboard, 7): the Waiting list with the
// "AI wasn't sure" banner, Review sent, and Empty. Synthetic data: the API answers are mocked, and
// calls the test does not answer get a 404.

const LAYLA = { id: "c00000000000000000000001", name: "Layla", nickname: null };
const AYAT = [
  { surah: 112, ayah: 1, surahNameAr: "الإخلاص", surahNameEn: "Al-Ikhlas", text: "قُلْ" },
];

type Note = {
  id: string;
  source: string;
  ayah: number;
  status: string;
  decision: string | null;
  /** A child without a teacher: the API does not say who it is. */
  shared?: boolean;
  /** An Arabic word or sentence, in place of the ayah. */
  reading?: { stage: "words" | "sentences"; text: string };
};

/** A note of Layla's in Al-Ikhlas, as the API shows it. */
const apiNote = ({ id, source, ayah, status, decision, shared, reading }: Note) => ({
  id,
  childId: shared ? null : LAYLA.id,
  source,
  subject: reading ? "arabic" : "quran",
  surah: reading ? null : 112,
  ayah: reading ? null : ayah,
  reading: reading ?? null,
  status,
  decision,
  decisions:
    reading || source === "uncertain_ayah"
      ? ["correct", "needs_practice", "poor_audio"]
      : ["noted"],
  attemptId: reading || source === "uncertain_ayah" ? "a00000000000000000000001" : null,
  createdAt: "2026-12-15T09:00:00.000Z",
  decidedAt: decision ? "2026-12-15T10:00:00.000Z" : null,
  child: shared ? null : LAYLA,
});

/** The teacher's API: the open notes given, and the decisions sent. */
async function mockTeacher(
  page: Page,
  notes: Note[] = [
    { id: "n1", source: "uncertain_ayah", ayah: 1, status: "open", decision: null },
    { id: "n2", source: "retry_limit", ayah: 2, status: "open", decision: null },
    { id: "n3", source: "unclear_audio", ayah: 3, status: "open", decision: null },
  ],
) {
  const sent: unknown[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });

    if (url.pathname === "/api/v1/auth/login") {
      return ok({
        token: "e2e-teacher-token",
        user: { id: "64b000000000000000000001", role: "teacher", name: "Mariam Saleh" },
      });
    }
    if (url.pathname === "/api/v1/quran/ayat") return ok({ ayat: AYAT });
    if (url.pathname === "/api/v1/teacher/notes") {
      const status = url.searchParams.get("status");
      const sources = url.searchParams.get("source")?.split(",") ?? [];
      const open: Record<string, number> = {};
      for (const note of notes) {
        if (note.status === "open") open[note.source] = (open[note.source] ?? 0) + 1;
      }
      const listed = notes.filter((n) => n.status === status && sources.includes(n.source));
      return ok({ open, notes: listed.map(apiNote) });
    }
    const one = notes.find((n) => url.pathname === `/api/v1/teacher/notes/${n.id}`);
    if (one) return ok({ note: apiNote(one) });
    const decided = url.pathname.match(/^\/api\/v1\/teacher\/notes\/(\w+)\/decision$/);
    if (decided && request.method() === "POST") {
      const body = request.postDataJSON() as { decision: string };
      sent.push({ id: decided[1], ...body });
      const note = notes.find((n) => n.id === decided[1]);
      if (note) Object.assign(note, { status: "closed", decision: body.decision });
      return ok({});
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return sent;
}

/** Signs the synthetic teacher in, then opens Reviews. */
async function openReviews(page: Page, locale = "en") {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-teacher");
  await page.getByRole("button", { name: "Start session" }).click();
  await page.waitForURL(/\/en\/teacher\//);
  await page.goto(`/${locale}/teacher/reviews`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const SUBTITLE =
  "Recordings our AI wasn’t sure about. Listen, then tell the child’s parent how it went.";

test.describe("Teacher's reviews", () => {
  test("an Arabic word and a sentence are reviewed too", async ({ page }) => {
    const sent = await mockTeacher(page, [
      {
        id: "n1",
        source: "reading_limit",
        ayah: 0,
        status: "open",
        decision: null,
        reading: { stage: "words", text: "قَمَر" },
      },
      {
        id: "n2",
        source: "unsure_reading",
        ayah: 0,
        status: "open",
        decision: null,
        reading: { stage: "sentences", text: "القَمَرُ جَميلٌ" },
      },
    ]);
    await openReviews(page);
    const rows = page.getByRole("main").getByRole("link", { name: /Arabic/ });
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText("Arabic sentence");
    await page.screenshot({ path: test.info().outputPath("arabic-list.png") });
    await rows.filter({ hasText: "Arabic word" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: /Arabic word .*قَمَر/ }),
    ).toBeVisible();
    // Only the Quran has these
    await expect(page.getByRole("button", { name: "Flag content" })).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath("arabic-review.png"), fullPage: true });
    await page.getByRole("button", { name: "Reviewed" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Review sent" })).toBeVisible();
    expect(sent).toEqual([{ id: "n1", decision: "correct" }]);
  });

  test("a child without a teacher: any teacher reviews, without the child's name", async ({
    page,
  }) => {
    const sent = await mockTeacher(page, [
      {
        id: "n1",
        source: "uncertain_ayah",
        ayah: 1,
        status: "open",
        decision: null,
        shared: true,
      },
    ]);
    await openReviews(page);
    const row = page.getByRole("main").getByRole("link", { name: /Surah/ });
    await expect(row).toContainText("A student");
    await expect(row).toContainText("No teacher yet · any teacher can review");
    await page.screenshot({ path: test.info().outputPath("shared-list.png") });
    await row.click();
    await expect(page.getByText("so you don’t see who it is")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("shared.png") });
    await page.getByRole("textbox", { name: /Your note for/ }).fill("Well done.");
    await page.getByRole("button", { name: "Needs practice" }).click();
    await expect(page.getByText(/A student.*’s parent will see your note\./)).toBeVisible();
    expect(sent).toHaveLength(1);
  });

  test("the Waiting list: the banner, and only what our AI wasn't sure about", async ({ page }) => {
    await mockTeacher(page);
    await openReviews(page);

    await expect(page.getByText(SUBTITLE)).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("Our AI wasn’t sure about these");
    await expect(page.getByRole("alert")).toContainText(
      "It couldn’t tell if these recordings were right. Your review decides what each child’s parent sees.",
    );
    const tabs = page.getByRole("navigation", { name: "Review lists" });
    await expect(tabs).toHaveText(/^Waiting · 2\s*Reviewed$/);

    // Two recordings, both "AI not sure" (three wrong tries too); the note with nothing to listen
    // to is not on this page.
    const rows = page.getByRole("main").getByRole("link", { name: /Surah/ });
    await expect(rows).toHaveCount(2);
    await expect(rows.getByText("AI not sure").filter({ visible: true })).toHaveCount(2);
    await expect(page.getByText("3 wrong tries")).toHaveCount(0);
    await expect(page.getByText("Ayah 3")).toHaveCount(0);
  });

  test("a sent review says so on its page, and leaves the Waiting list", async ({ page }) => {
    const sent = await mockTeacher(page);
    await openReviews(page);

    await page.getByRole("link", { name: /Ayah 1/ }).click();
    await page.waitForURL(/\/teacher\/reviews\/recording$/);
    // The recitation review sends a decision with its own button, and stays on the page.
    await page.getByRole("button", { name: "Reviewed" }).click();
    const toast = page.getByRole("status").filter({ hasText: "Review sent" });
    await expect(toast).toContainText(/Layla.*’s parent will see your note\./);
    expect(sent).toEqual([{ id: "n1", decision: "correct" }]);

    // Back to the list, on Reviewed: one recording still waits.
    await page.getByRole("link", { name: "Back to reviews" }).click();
    await page.waitForURL(/\/teacher\/reviews\?tab=reviewed$/);
    await expect(page.getByRole("navigation", { name: "Review lists" })).toContainText(
      "Waiting · 1",
    );
    await expect(page.getByText(SUBTITLE)).toBeVisible();
  });

  test("says so when nothing waits, in Arabic too", async ({ page }) => {
    await mockTeacher(page, []);
    await openReviews(page, "ar");

    await expect(page.getByRole("heading", { name: "لا توجد تلاوات للمراجعة" })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "قوائم المراجعة" })).toHaveText(
      /^بانتظار المراجعة\s*تمت مراجعتها$/,
    );
  });
});
