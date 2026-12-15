import { test, expect, type Page } from "@playwright/test";

// The teacher's Quran reviews: the "To note" tab, with the notes that have nothing to listen to
// (every recording of an ayah was unclear, or a session ran out of time). Synthetic data: the API
// answers are mocked, and calls the test does not answer get a 404.

const LAYLA = { id: "c00000000000000000000001", name: "Layla", nickname: null };
const AYAT = [
  { surah: 112, ayah: 1, surahNameAr: "الإخلاص", surahNameEn: "Al-Ikhlas", text: "قُلْ" },
];

type Note = { id: string; source: string; ayah: number; status: string; decision: string | null };

/** A note of Layla's in Al-Ikhlas, as the API shows it. */
const apiNote = ({ id, source, ayah, status, decision }: Note) => ({
  id,
  childId: LAYLA.id,
  source,
  surah: 112,
  ayah,
  status,
  decision,
  decisions: source === "uncertain_ayah" ? ["correct", "needs_practice", "poor_audio"] : ["noted"],
  attemptId: source === "uncertain_ayah" ? "a00000000000000000000001" : null,
  createdAt: "2026-12-15T09:00:00.000Z",
  decidedAt: decision ? "2026-12-15T10:00:00.000Z" : null,
  child: LAYLA,
});

/** The teacher's API: three open notes, and the decisions sent (or a failure). */
async function mockTeacher(page: Page, decisionStatus = 200) {
  const notes: Note[] = [
    { id: "n1", source: "uncertain_ayah", ayah: 1, status: "open", decision: null },
    { id: "n2", source: "unclear_audio", ayah: 2, status: "open", decision: null },
    { id: "n3", source: "incomplete_session", ayah: 3, status: "open", decision: null },
  ];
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
    const decided = url.pathname.match(/^\/api\/v1\/teacher\/notes\/(\w+)\/decision$/);
    if (decided && request.method() === "POST") {
      sent.push({ id: decided[1], ...(request.postDataJSON() as object) });
      if (decisionStatus !== 200) {
        return route.fulfill({ status: decisionStatus, json: { message: "No" } });
      }
      const note = notes.find((n) => n.id === decided[1]);
      if (note) Object.assign(note, { status: "closed", decision: "noted" });
      return ok({});
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return sent;
}

/** Signs the synthetic teacher in, then opens the "To note" tab of Quran reviews. */
async function openToNote(page: Page) {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-teacher");
  await page.getByRole("button", { name: "Start session" }).click();
  await page.waitForURL(/\/en\/teacher\//);
  await page.goto("/en/teacher/reviews?tab=to-note");
  await expect(page.getByRole("heading", { level: 1, name: "Quran reviews" })).toBeVisible();
}

test.describe("Teacher's Quran reviews: To note", () => {
  test("lists the notes with nothing to listen to, and marks one noted", async ({ page }) => {
    const sent = await mockTeacher(page);
    await openToNote(page);

    const tabs = page.getByRole("navigation", { name: "Review lists" });
    await expect(tabs.getByText("Waiting · 1")).toBeVisible();
    await expect(tabs.getByText("To note · 2")).toBeVisible();
    await expect(page.getByText("3 unclear recordings")).toBeVisible();
    await expect(page.getByText("Time ran out here")).toBeVisible();

    await page
      .getByRole("button", { name: "Mark as noted: Layla, Surah Al-Ikhlas, Ayah 2" })
      .click();
    await expect(page.getByText("3 unclear recordings")).toHaveCount(0);
    await expect(tabs.getByText("To note · 1")).toBeVisible();
    expect(sent).toEqual([{ id: "n2", decision: "noted" }]);

    // Reviewed shows it as noted, as a row that opens nothing
    await tabs.getByText("Reviewed").click();
    await expect(page.getByText("Surah Al-Ikhlas · Ayah 2")).toBeVisible();
    await expect(page.getByText("Noted", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /Ayah 2/ })).toHaveCount(0);
  });

  test("keeps the note and says so when marking it fails", async ({ page }) => {
    await mockTeacher(page, 500);
    await openToNote(page);

    await page
      .getByRole("button", { name: "Mark as noted: Layla, Surah Al-Ikhlas, Ayah 3" })
      .click();
    await expect(page.getByRole("alert")).toHaveText("We couldn’t save that. Try again.");
    await expect(page.getByText("Time ran out here")).toBeVisible();
  });
});
