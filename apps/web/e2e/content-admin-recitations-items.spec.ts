import { test, expect, type Page, type Route } from "@playwright/test";

// The reciter's recitation under the Quran plans (docs/contracts/reference-recitations.md) and the
// content admin's own Arabic items (docs/contracts/arabic-items.md,
// arabic-voice.md). Synthetic data only: the API answers are mocked, and calls the test does not
// answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda K." },
};

const SURAHS = [
  {
    surah: 1,
    nameAr: "الفاتحة",
    nameEn: "Al-Fatiha",
    ayat: 7,
    uploaded: 7,
    bundled: true,
    inApp: true,
  },
  {
    surah: 103,
    nameAr: "العصر",
    nameEn: "Al-Asr",
    ayat: 1,
    uploaded: 0,
    bundled: false,
    inApp: false,
  },
];
const word = (position: number, text: string, timed: boolean) => ({
  position,
  text,
  startMs: timed ? (position - 1) * 500 : null,
  endMs: timed ? position * 500 : null,
});
const ayah = (timed: boolean) => ({
  ayah: 1,
  text: "وَٱلْعَصْرِ",
  words: [word(1, "وَٱلْعَصْرِ", timed)],
  hasFile: timed,
  durationMs: timed ? 1400 : null,
  uploadedAt: timed ? "2026-12-23T10:00:00.000Z" : null,
  audioUrl: timed ? "/api/v1/quran/ayat/103/1/audio" : null,
});
const BUILT_IN = {
  letters: [{ code: "L-BA", letter: "ب", name: { ar: "باء", en: "Baa" } }],
  words: [{ code: "W-BAYT", word: "بَيْت", meaning: { ar: "مكان نسكن فيه", en: "house" } }],
  sentences: [],
};
const MY_WORD = {
  code: "W-6650A1B2C3D4E5F601234567",
  kind: "word",
  content: { word: "سَمَك", meaning: { ar: "يعيش في الماء", en: "fish" } },
  voice: null,
  ready: false,
  updatedAt: "2026-12-23T10:00:00.000Z",
};
const TAKES = [1, 2, 3, 4].map((seed) => ({
  seed,
  heardRight: seed === 2 ? true : seed === 4 ? null : false,
  audioUrl: `/api/v1/content/arabic-items/${MY_WORD.code}/voice-takes/${seed}`,
}));

type Sent = { path: string; method: string; body: unknown };

/** The mocked answers of the two sections. */
function answer(route: Route, path: string, method: string, sent: Sent[], uploads: number) {
  if (path === "/api/v1/content/reference-surahs") {
    return route.fulfill({ json: { status: "success", surahs: SURAHS } });
  }
  if (path === "/api/v1/content/reference-surahs/103") {
    const surah = { surah: 103, nameAr: "العصر", nameEn: "Al-Asr", bundled: false, inApp: false };
    return route.fulfill({ json: { status: "success", surah: { ...surah, ayat: [ayah(false)] } } });
  }
  if (path === "/api/v1/content/reference-surahs/103/ayat/1" && method === "PUT") {
    if (uploads === 1) {
      return route.fulfill({
        status: 422,
        json: { status: "fail", problem: "WORDS_DIFFER", wordsDiffer: [1], durationMs: 900 },
      });
    }
    return route.fulfill({ json: { status: "success", ayah: ayah(true), surahInApp: true } });
  }
  if (path === "/api/v1/content/arabic-items" && method === "GET") {
    const items = sent.some((one) => one.method === "POST" && one.path === path) ? [MY_WORD] : [];
    return route.fulfill({ json: { status: "success", builtIn: BUILT_IN, items } });
  }
  if (path === "/api/v1/content/arabic-items" && method === "POST") {
    return route.fulfill({ status: 201, json: { status: "success", item: MY_WORD } });
  }
  if (path.endsWith("/voice-takes")) {
    const takes = method === "POST" ? TAKES : [];
    return route.fulfill({ json: { status: "success", text: "سَمَك", takes } });
  }
  if (path.endsWith("/voice") && method === "PUT") {
    return route.fulfill({
      json: { status: "success", voice: { text: "سَمَك", approvedAt: "x" } },
    });
  }
  return null;
}

/** Signs the synthetic content admin in; returns what the page sent. */
async function signIn(page: Page) {
  const sent: Sent[] = [];
  let uploads = 0;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const json = request.headers()["content-type"]?.includes("application/json");
    sent.push({
      path,
      method,
      body: json && request.postData() ? JSON.parse(request.postData()!) : null,
    });
    if (path === "/api/v1/auth/login") {
      return route.fulfill({ json: { status: "success", ...CONTENT_ADMIN } });
    }
    if (path === "/api/v1/notifications") {
      return route.fulfill({
        json: { status: "success", unread: 0, notifications: [], next: null },
      });
    }
    if (path === "/api/v1/quran/ayat")
      return route.fulfill({ json: { status: "success", ayat: [] } });
    if (path === "/api/v1/content/arabic-levels") {
      return route.fulfill({ json: { status: "success", levels: [] } });
    }
    if (path === "/api/v1/content/quran-plans") {
      return route.fulfill({ json: { status: "success", plans: [] } });
    }
    if (path === "/api/v1/content/planets") {
      const planets = { quran: [], faith: [], character: [], story: [] };
      return route.fulfill({ json: { status: "success", planets, tasks: [] } });
    }
    if (path === "/api/v1/content") {
      return route.fulfill({ json: { status: "success", items: [], total: 0, pages: 0 } });
    }
    if (path.startsWith("/api/v1/content/reference-surahs/103/ayat/")) uploads += 1;
    const done = answer(route, path, method, sent, uploads);
    if (done) return done;
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  return sent;
}

async function openPlan(page: Page, planet: "quran" | "arabic") {
  await page.goto(`/en/admin/planets-content?open=${planet}`);
  const link = planet === "quran" ? "Edit plan" : "Add letters, words and sentences";
  await page.getByRole("link", { name: link }).click();
}

/** Chooses the mp3 with the section's upload button, as a person would. */
async function chooseMp3(page: Page, button: ReturnType<Page["getByRole"]>) {
  const chooser = page.waitForEvent("filechooser");
  await button.click();
  await (await chooser).setFiles(MP3);
}

const MP3 = { name: "103001.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("ID3 synthetic") };

test("the reciter's file of an ayah: refused with the reason, then kept with its words", async ({
  page,
}) => {
  await signIn(page);
  await openPlan(page, "quran");
  const section = page.getByRole("region", { name: "The reciter's recitation" });
  await expect(section.getByRole("link", { name: /tanzil\.net/ })).toHaveAttribute(
    "href",
    "https://tanzil.net",
  );
  await section.getByRole("combobox", { name: "Surah" }).selectOption("103");
  await expect(section.getByText("0 of 1 ayat uploaded")).toBeVisible();
  await expect(section.getByText("No file yet")).toBeVisible();

  await chooseMp3(page, section.getByRole("button", { name: "Upload the mp3" }));
  await expect(
    section.getByText("The file's words are not this ayah's. Words that differ: 1."),
  ).toBeVisible();

  await chooseMp3(page, section.getByRole("button", { name: "Upload the mp3" }));
  await expect(section.getByText("Checked", { exact: true })).toBeVisible();
  await expect(section.getByText(/the surah can now be chosen in the plans/)).toBeVisible();
  await expect(section.getByRole("button", { name: "وَٱلْعَصْرِ" })).toBeVisible();
  await expect(section.getByRole("button", { name: "Upload another mp3" })).toBeVisible();
});

test("a bundled surah cannot be uploaded again", async ({ page }) => {
  await signIn(page);
  await openPlan(page, "quran");
  const section = page.getByRole("region", { name: "The reciter's recitation" });
  await page.route("**/api/v1/content/reference-surahs/1", (route) =>
    route.fulfill({
      json: {
        status: "success",
        surah: {
          surah: 1,
          nameAr: "الفاتحة",
          nameEn: "Al-Fatiha",
          bundled: true,
          inApp: true,
          ayat: [],
        },
      },
    }),
  );
  await section.getByRole("combobox", { name: "Surah" }).selectOption("1");
  await expect(section.getByText("Comes with the app", { exact: true })).toBeVisible();
  await expect(section.getByText(/cannot be uploaded again/)).toBeVisible();
});

test("a new word: written, then its voice made and one take approved", async ({ page }) => {
  const sent = await signIn(page);
  await openPlan(page, "arabic");
  const section = page.getByRole("region", { name: "Your Arabic items" });
  await expect(section.getByText("You have not written any items yet.")).toBeVisible();

  await section.getByRole("button", { name: "Add a word" }).click();
  await section.getByRole("textbox", { name: "The word" }).fill("سَمَك");
  await section.getByRole("textbox", { name: "Meaning in Arabic" }).fill("يعيش في الماء");
  await section.getByRole("textbox", { name: "Meaning in English" }).fill("fish");
  await section.getByRole("button", { name: "Save" }).click();
  await expect(section.getByText("Needs its voice")).toBeVisible();
  const created = sent.find(
    (one) => one.method === "POST" && one.path === "/api/v1/content/arabic-items",
  );
  expect(created?.body).toEqual({
    kind: "word",
    content: { word: "سَمَك", meaning: { ar: "يعيش في الماء", en: "fish" } },
  });

  await section.getByRole("button", { name: "Voice" }).click();
  await section.getByRole("button", { name: "Make takes" }).click();
  await expect(section.getByText("Take 2")).toBeVisible();
  await expect(section.getByText("Heard right", { exact: true })).toHaveCount(1);
  await expect(section.getByText("Not heard right")).toHaveCount(2);
  await expect(section.getByText("Not checked")).toHaveCount(1);
  await section.getByRole("button", { name: "Approve" }).nth(1).click();
  const approved = sent.find((one) => one.method === "PUT" && one.path.endsWith("/voice"));
  expect(approved?.body).toEqual({ seed: 2 });
});

test("a new letter: written, then its name and its sound uploaded", async ({ page }) => {
  await signIn(page);
  const letter = {
    code: "L-6650A1B2C3D4E5F601234567",
    kind: "letter",
    content: { letter: "ة", name: { ar: "تاء مربوطة", en: "Ta marbuta" } },
    voice: null,
    recordings: { name: false, sound: false },
    ready: false,
    updatedAt: "2026-12-25T10:00:00.000Z",
  };
  let items: object[] = [];
  let created: unknown;
  const uploads: string[] = [];
  await page.route("**/api/v1/content/arabic-items**", (route) => {
    if (route.request().method() === "POST") {
      created = route.request().postDataJSON();
      items = [letter];
      return route.fulfill({ status: 201, json: { status: "success", item: letter } });
    }
    return route.fulfill({ json: { status: "success", builtIn: BUILT_IN, items } });
  });
  await page.route("**/api/v1/content/arabic-items/*/recordings/*", (route) => {
    const kind = new URL(route.request().url()).pathname.split("/").at(-1)!;
    uploads.push(kind);
    // The first file is refused
    if (uploads.length === 1) return route.fulfill({ status: 415, json: { status: "fail" } });
    const recordings = { name: true, sound: kind === "sound" };
    const item = { ...letter, recordings, ready: recordings.sound };
    items = [item];
    return route.fulfill({ json: { status: "success", item } });
  });
  await openPlan(page, "arabic");
  const section = page.getByRole("region", { name: "Your Arabic items" });
  await section.getByRole("button", { name: "Add a letter", exact: true }).click();
  await section.getByRole("textbox", { name: "The letter" }).fill("ة");
  await section.getByRole("textbox", { name: "Its name in Arabic" }).fill("تاء مربوطة");
  await section.getByRole("textbox", { name: "Its name in English" }).fill("Ta marbuta");
  await section.getByRole("button", { name: "Save" }).click();
  await expect(section.getByText("Needs its recordings")).toBeVisible();
  expect(created).toEqual({ kind: "letter", content: letter.content });

  await chooseMp3(page, section.getByRole("button", { name: "Upload: The letter’s name" }));
  await expect(section.getByText("Choose an mp3, m4a or wav file.")).toBeVisible();
  await chooseMp3(page, section.getByRole("button", { name: "Upload: The letter’s name" }));
  await expect(section.getByRole("button", { name: "Replace: The letter’s name" })).toBeVisible();
  await chooseMp3(page, section.getByRole("button", { name: "Upload: The letter’s sound" }));
  await expect(section.getByText("Ready for children")).toBeVisible();
  expect(uploads).toEqual(["name", "name", "sound"]);

  // A question can be about it
  await section.getByRole("button", { name: "Add a letter question" }).click();
  await section.getByRole("combobox", { name: "The letter" }).selectOption(letter.code);
});

test("a letter question sends its choices and its answer", async ({ page }) => {
  const sent = await signIn(page);
  await openPlan(page, "arabic");
  const section = page.getByRole("region", { name: "Your Arabic items" });

  await section.getByRole("button", { name: "Add a letter question" }).click();
  await section.getByRole("combobox", { name: "The letter" }).selectOption("L-BA");
  await section.getByRole("textbox", { name: "The question in Arabic" }).fill("أين النقطة؟");
  await section.getByRole("textbox", { name: "The question in English" }).fill("Where is the dot?");
  await section.getByRole("textbox", { name: "Choice a in Arabic" }).fill("تحت");
  await section.getByRole("textbox", { name: "Choice a in English" }).fill("Below");
  await section.getByRole("textbox", { name: "Choice b in Arabic" }).fill("فوق");
  await section.getByRole("textbox", { name: "Choice b in English" }).fill("Above");
  await section.getByRole("button", { name: "Add a choice" }).click();
  await section.getByRole("textbox", { name: "Choice c in Arabic" }).fill("وسط");
  await section.getByRole("textbox", { name: "Choice c in English" }).fill("Middle");
  await section.getByRole("radio", { name: "The right answer" }).nth(0).check();
  await section.getByRole("button", { name: "Save" }).click();

  const created = sent.find(
    (one) => one.method === "POST" && one.path === "/api/v1/content/arabic-items",
  );
  expect(created?.body).toEqual({
    kind: "letterQuestion",
    content: {
      letterCode: "L-BA",
      prompt: { ar: "أين النقطة؟", en: "Where is the dot?" },
      choices: [
        { ar: "تحت", en: "Below", id: "a" },
        { ar: "فوق", en: "Above", id: "b" },
        { ar: "وسط", en: "Middle", id: "c" },
      ],
      answer: "a",
    },
  });
});
