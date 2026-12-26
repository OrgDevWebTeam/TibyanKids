import { test, expect, type Page } from "@playwright/test";
import { toneWav } from "./tone";

// The teacher's recitation review (Figma "Teacher dashboard", 11 · Recitation review): what the AI
// found in one recited ayah, and the teacher's decision with a note for the parent. Synthetic data:
// the API answers are mocked, and calls the test does not answer get a 404.

// A made-up sound in place of the microphone, for the teacher's voice note
test.use({
  permissions: ["microphone"],
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  },
});

const LAYLA = { id: "c00000000000000000000001", name: "Layla", nickname: null };
const AYAT = [1, 2, 3, 4].map((ayah) => ({
  surah: 112,
  ayah,
  surahNameAr: "الإخلاص",
  surahNameEn: "Al-Ikhlas",
  text: ayah === 3 ? "لَمْ يَلِدْ وَلَمْ يُولَدْ" : "قُلْ",
}));

/**
 * The teacher's API: one recording waiting, and the decisions sent. With `recording`, the note's
 * recording is open to the teacher and served with that content type.
 */
async function mockTeacher(page: Page, { recording }: { recording?: string } = {}) {
  const note = {
    id: "n1",
    childId: LAYLA.id,
    source: "uncertain_ayah",
    surah: 112,
    ayah: 3,
    status: "open",
    decision: null as string | null,
    comment: null as string | null,
    voice: null as { available: boolean } | null,
    decisions: ["correct", "needs_practice", "poor_audio"],
    attemptId: "a00000000000000000000001",
    aiDecision: "uncertain",
    aiChecked: true,
    level: "intermediate",
    findings: [
      { wordIndex: 4, category: "tajweed", code: "ERR_TAJ_MADD_SHORT", confidence: 0.61 },
      { wordIndex: 2, category: "tajweed", code: "ERR_TAJ_QALQALA_OMIT", confidence: 0.7 },
    ],
    earlierAttempts: [
      { at: "2026-12-13T09:00:00.000Z", decision: "error", decidedBy: "ai", findings: [{}, {}] },
    ],
    createdAt: "2026-12-16T09:00:00.000Z",
    decidedAt: null as string | null,
    child: LAYLA,
  };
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
      const listed = note.status === url.searchParams.get("status") ? [note] : [];
      return ok({ open: note.status === "open" ? { uncertain_ayah: 1 } : {}, notes: listed });
    }
    if (url.pathname === "/api/v1/teacher/notes/n1") return ok({ note });
    if (recording && url.pathname === "/api/v1/teacher/notes/n1/recording-link") {
      return route.fulfill({
        status: 201,
        json: { status: "success", token: "e2e-link", expiresInSeconds: 300 },
      });
    }
    if (recording && url.pathname === "/api/v1/recordings") {
      // A file type the browser cannot play: bytes that are not a sound it knows
      const body = recording === "audio/wav" ? toneWav() : Buffer.from("not a sound");
      return route.fulfill({ status: 200, contentType: recording, body });
    }
    if (url.pathname === `/api/v1/teacher/children/${LAYLA.id}`) {
      return ok({
        child: LAYLA,
        profile: {
          lastAyah: null,
          repeatedErrors: [
            { surah: 112, ayah: 3, wordIndex: 4, code: "ERR_TAJ_MADD_SHORT", count: 2 },
          ],
        },
      });
    }
    if (url.pathname === "/api/v1/teacher/quran-reports" && request.method() === "POST") {
      sent.push({ report: request.postDataJSON() as object });
      return route.fulfill({ status: 201, json: { status: "success", report: { id: "r1" } } });
    }
    if (url.pathname === "/api/v1/teacher/notes/n1/decision" && request.method() === "POST") {
      const form = request.headers()["content-type"]?.startsWith("multipart/")
        ? (request.postDataBuffer()?.toString("latin1") ?? "")
        : null;
      const field = (name: string) =>
        form?.match(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`))?.[1];
      const body =
        form === null
          ? (request.postDataJSON() as { decision: string; comment?: string })
          : { decision: field("decision") ?? "", comment: field("comment") };
      const voice = form?.includes('name="audio"') ?? false;
      sent.push(voice ? { ...body, voice } : body);
      Object.assign(note, {
        status: "closed",
        decision: body.decision,
        comment: body.comment ?? null,
        voice: voice ? { available: true } : null,
        decidedAt: new Date().toISOString(),
      });
      return ok({});
    }
    if (note.voice && url.pathname === "/api/v1/teacher/notes/n1/voice") {
      return route.fulfill({ status: 200, contentType: "audio/wav", body: toneWav() });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return sent;
}

/** Signs the synthetic teacher in, then opens Layla's recording from Reviews. */
async function openRecording(page: Page) {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-teacher");
  await page.getByRole("button", { name: "Start session" }).click();
  await page.waitForURL(/\/en\/teacher\//);
  await page.goto("/en/teacher/reviews");
  await page.getByRole("link", { name: /Ayah 3/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Surah Al-Ikhlas · Ayah 3 · Attempt 2" }),
  ).toBeVisible();
}

test.describe("Teacher's recitation review", () => {
  test("shows what the AI found, and sends Needs practice with a note", async ({ page }) => {
    const sent = await mockTeacher(page);
    await openRecording(page);

    await expect(page.getByText("Waiting for review")).toBeVisible();
    await expect(page.getByText("Our AI wasn’t sure")).toBeVisible();
    await expect(page.getByRole("heading", { name: "AI output and flags (2)" })).toBeVisible();
    await expect(page.getByText("Low (61%)")).toBeVisible();
    await expect(page.getByText("Madd too short")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Prior attempts (1)" })).toBeVisible();
    await expect(page.getByText("Al-Ikhlas (ayahs 1–4)")).toBeVisible();
    await expect(page.getByText("Madd", { exact: true })).toBeVisible();
    // No recording is open to the teacher here (the link answers 404): nothing to play
    await expect(page.getByText("This recording is no longer available.")).toBeVisible();
    await expect(page.getByRole("button", { name: /Play/ })).toHaveCount(0);

    await page.getByRole("textbox", { name: /Your note for/ }).fill("Hold the madd for 4 counts.");
    await expect(page.getByText(/Draft saved/)).toBeVisible();
    await page.getByRole("button", { name: "Needs practice" }).click();

    await expect(page.getByRole("status").getByText("Review sent")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your note (sent)" })).toBeVisible();
    await expect(page.getByText("Hold the madd for 4 counts.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Needs practice" })).toHaveCount(0);
    expect(sent).toEqual([{ decision: "needs_practice", comment: "Hold the madd for 4 counts." }]);
  });

  test("sends Cannot assess with its reason", async ({ page }) => {
    const sent = await mockTeacher(page);
    await openRecording(page);

    await page.getByRole("button", { name: "Cannot assess" }).click();
    const dialog = page.getByRole("dialog", { name: "Can’t assess this recording?" });
    await dialog.getByRole("combobox", { name: "Reason" }).selectOption("quiet");
    await dialog.getByRole("textbox", { name: /Note for the child/ }).fill("Hold the phone close");
    await dialog.getByRole("button", { name: "Request re-recording" }).click();

    await expect(page.getByText("Reviewed", { exact: true }).first()).toBeVisible();
    expect(sent).toEqual([
      { decision: "poor_audio", comment: "The recording is too quiet. Hold the phone close" },
    ]);
  });

  test("flags the ayah's content, and the parent never sees it", async ({ page }) => {
    const sent = await mockTeacher(page);
    await openRecording(page);

    await page.getByRole("button", { name: "Flag content" }).click();
    const dialog = page.getByRole("dialog", { name: "Flag this content" });
    await expect(
      dialog.getByText("Surah Al-Ikhlas · Ayah 3 · verse text and reference audio"),
    ).toBeVisible();
    // "Something else" needs details
    await dialog.getByRole("radio", { name: "Something else" }).check();
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(dialog.getByText("Tell us what’s wrong.")).toBeVisible();
    expect(sent).toEqual([]);

    await dialog.getByRole("radio", { name: "Reference audio is wrong" }).check();
    await dialog.getByRole("textbox", { name: /Details/ }).fill("The reciter stops early");
    await dialog.getByRole("button", { name: "Send report" }).click();

    await expect(page.getByRole("status").getByText("Report sent")).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(sent).toEqual([
      {
        report: {
          surah: 112,
          ayah: 3,
          reason: "reference_audio",
          details: "The reciter stops early",
        },
      },
    ]);
  });

  test("plays the child's recording, at a slower speed too", async ({ page }) => {
    await mockTeacher(page, { recording: "audio/wav" });
    await openRecording(page);

    const play = page.getByRole("button", { name: "Play the recording" });
    await expect(play).toBeEnabled();
    await expect(page.getByText("0:00 / 0:01")).toBeVisible();
    await expect(page.getByText("This recording is no longer available.")).toHaveCount(0);

    await page.getByRole("button", { name: /Playback speed 1×/ }).click();
    await expect(page.getByRole("button", { name: /Playback speed 0\.75×/ })).toBeVisible();
    await play.click();
    // A second of sound: it ends, and Play comes back
    await expect(page.getByRole("button", { name: "Play the recording" })).toBeVisible({
      timeout: 5000,
    });
  });

  test("a recording the browser can't play asks for a new one through Cannot assess", async ({
    page,
  }) => {
    const sent = await mockTeacher(page, { recording: "audio/3gpp" });
    await openRecording(page);

    const problem = page.getByRole("alert").filter({ hasText: "We can’t play this recording" });
    await expect(problem).toContainText("The file type (.3gp) isn’t supported");
    await expect(page.getByRole("button", { name: "Play the recording" })).toBeDisabled();

    await problem.getByRole("button", { name: "Request a new recording" }).click();
    const dialog = page.getByRole("dialog", { name: "Can’t assess this recording?" });
    await expect(dialog.getByRole("combobox", { name: "Reason" })).toHaveValue("unplayable");
    await dialog.getByRole("button", { name: "Request re-recording" }).click();
    await expect(page.getByText("Reviewed", { exact: true }).first()).toBeVisible();
    expect(sent).toEqual([{ decision: "poor_audio", comment: "The recording can’t be played" }]);
  });
});

test.describe("The teacher's voice for the parent", () => {
  test("records a voice note, hears it and sends it with no text", async ({ page }) => {
    const sent = await mockTeacher(page, { recording: "audio/wav" });
    await openRecording(page);

    await page.getByRole("button", { name: "Record a voice note" }).click();
    await expect(page.getByText("Recording…")).toBeVisible();
    // Nothing is sent while the microphone is on
    await expect(page.getByRole("button", { name: "Reviewed", exact: true })).toBeDisabled();
    await expect(page.getByText("0:01 / 2:00")).toBeVisible();
    await page.getByRole("button", { name: "Stop" }).click();

    await page.getByRole("button", { name: "Play your voice note" }).click();
    await expect(
      page.getByRole("slider", { name: "Position in the recording" }).last(),
    ).toBeVisible();
    await page.getByRole("button", { name: "Reviewed", exact: true }).click();

    await expect(page.getByRole("status").getByText("Review sent")).toBeVisible();
    expect(sent).toEqual([{ decision: "correct", comment: undefined, voice: true }]);
    await expect(page.getByRole("heading", { name: "Your note (sent)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Play your voice note" })).toBeVisible();
  });

  test("a deleted voice note is not sent", async ({ page }) => {
    const sent = await mockTeacher(page, { recording: "audio/wav" });
    await openRecording(page);
    await page.getByRole("button", { name: "Record a voice note" }).click();
    await expect(page.getByText("0:01 / 2:00")).toBeVisible();
    await page.getByRole("button", { name: "Stop" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("textbox", { name: /Your note for/ }).fill("Well done.");
    await page.getByRole("button", { name: "Reviewed", exact: true }).click();
    await expect(page.getByRole("status").getByText("Review sent")).toBeVisible();
    expect(sent).toEqual([{ decision: "correct", comment: "Well done." }]);
    await expect(page.getByRole("button", { name: "Play your voice note" })).toHaveCount(0);
  });
});
