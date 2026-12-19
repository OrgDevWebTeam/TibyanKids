import { apiRequest, type ApiResult } from "@/lib/api/client";
import { type AgeBand, LEVELS, type Level } from "./content-list";
import { saveContent } from "./add-content";

// Add content · Faith and Manners (tibyan v2, "content admin" · Planet content, 568-197656 and
// 568-198080): a lesson for the Faith or the Manners planet, in English and Arabic, with its Faith
// or Manners card, an optional video and optional questions (docs/contracts/content-add.md v1.1).

export { LEVELS };
export type { Level };

/** The planet, as the API's domain. */
export type Planet = "faith" | "character";

export const FAITH_SOURCES = ["quran", "hadith"] as const;
export type FaithSource = (typeof FAITH_SOURCES)[number];

export const MANNERS_PLACES = ["home", "school", "friends"] as const;
export type MannersPlace = (typeof MANNERS_PLACES)[number];

export type Words = { en: string; ar: string };

/** One question with three choices in both languages (Ola's "Question 3": A, B, C). */
export type Question = { key: number; prompt: Words; choices: Words[]; answer: number };

export const CHOICES = 3;
/** The API keeps up to 30 questions. */
export const MOST_QUESTIONS = 30;

export type PlanetForm = {
  title: string;
  arabicTitle: string;
  age: AgeBand;
  level: Level;
  source: FaithSource | null;
  reference: string;
  learns: Words;
  place: MannersPlace | null;
  situation: Words;
  goodManner: Words;
  keepChallenges: boolean;
  questions: Question[];
};

const noWords = (): Words => ({ en: "", ar: "" });

export const newQuestion = (key: number): Question => ({
  key,
  prompt: noWords(),
  choices: Array.from({ length: CHOICES }, noWords),
  answer: 0,
});

export const EMPTY_PLANET: PlanetForm = {
  title: "",
  arabicTitle: "",
  age: "6-8",
  level: "beginner",
  source: null,
  reference: "",
  learns: noWords(),
  place: null,
  situation: noWords(),
  goodManner: noWords(),
  keepChallenges: true,
  questions: [newQuestion(1)],
};

/** What can be missing from a planet lesson, in the order the form shows it. */
export const PLANET_MISSING = [
  "title",
  "arabicTitle",
  "source",
  "reference",
  "learns",
  "learnsAr",
  "place",
  "situation",
  "situationAr",
  "goodManner",
  "goodMannerAr",
  "questions",
  "video",
] as const;
export type PlanetMissing = (typeof PLANET_MISSING)[number];

const blank = (text: string) => text.trim() === "";
const whole = (words: Words) => !blank(words.en) && !blank(words.ar);

/** A question with its prompt and every choice written in both languages. */
export const questionDone = (question: Question) =>
  whole(question.prompt) && question.choices.every(whole);

/**
 * Everything the lesson needs before it goes to review. A video still uploading or being made
 * ready must finish first; the video itself is optional.
 */
export function planetProblems(form: PlanetForm, planet: Planet, videoBusy = false) {
  const faith = planet === "faith";
  const missing: Record<PlanetMissing, boolean> = {
    title: blank(form.title),
    arabicTitle: blank(form.arabicTitle),
    source: faith && form.source === null,
    reference: faith && blank(form.reference),
    learns: faith && blank(form.learns.en),
    learnsAr: faith && blank(form.learns.ar),
    place: !faith && form.place === null,
    situation: !faith && blank(form.situation.en),
    situationAr: !faith && blank(form.situation.ar),
    goodManner: !faith && blank(form.goodManner.en),
    goodMannerAr: !faith && blank(form.goodManner.ar),
    questions:
      form.keepChallenges && (form.questions.length === 0 || !form.questions.every(questionDone)),
    video: videoBusy,
  };
  return PLANET_MISSING.filter((key) => missing[key]);
}

/** What a draft needs: the API keeps nothing without an English title. */
export const planetDraftProblems = (form: PlanetForm): PlanetMissing[] =>
  blank(form.title) ? ["title"] : [];

/** The API's body. The questions go only when they are whole; "Leave challenges out" removes them. */
export function planetBody(form: PlanetForm, planet: Planet) {
  const text = (value: string) => (blank(value) ? null : value.trim());
  const words = (value: Words) => ({ en: text(value.en), ar: text(value.ar) });
  const trimmed = (value: Words) => ({ en: value.en.trim(), ar: value.ar.trim() });
  const questionsReady =
    form.questions.length > 0 &&
    form.questions.every(questionDone) &&
    !blank(form.title) &&
    !blank(form.arabicTitle);
  const material = !form.keepChallenges
    ? null
    : questionsReady
      ? {
          format: planet,
          title: { en: form.title.trim(), ar: form.arabicTitle.trim() },
          questions: form.questions.map((question, index) => ({
            code: `q${index + 1}`,
            prompt: trimmed(question.prompt),
            choices: question.choices.map((choice, place) => ({
              code: "abc"[place],
              label: trimmed(choice),
            })),
            answer: "abc"[question.answer],
          })),
        }
      : undefined;
  return {
    title: form.title.trim(),
    type: "lesson",
    ageBand: form.age,
    level: form.level,
    language: "en",
    domain: planet,
    pillars: [planet],
    arabic: { title: text(form.arabicTitle) },
    ...(planet === "faith"
      ? {
          faith: {
            source: form.source,
            reference: text(form.reference),
            learns: words(form.learns),
          },
        }
      : {
          manners: {
            place: form.place,
            situation: words(form.situation),
            goodManner: words(form.goodManner),
          },
        }),
    ...(material === undefined ? {} : { material }),
  };
}

/** Saves the lesson as a draft: creates it the first time, then changes it. */
export const savePlanet = (token: string, form: PlanetForm, planet: Planet, id: string | null) =>
  saveContent(token, planetBody(form, planet), id);

export type VideoStatus = "processing" | "ready" | "failed";
export type SavedVideo = {
  fileName: string;
  size: number | null;
  mimeType: string | null;
  durationSeconds: number | null;
  status: VideoStatus;
  uploadedAt: string;
};

/** Ola's "MP4, MOV, WebM, AVI or MKV · up to 200 MB": what the file picker offers. */
export const VIDEO_ACCEPT =
  "video/mp4,video/quicktime,video/webm,video/x-msvideo,video/x-matroska,.mp4,.mov,.webm,.avi,.mkv";
export const VIDEO_MAX_BYTES = 200 * 1024 * 1024;
const VIDEO_ENDINGS = ["mp4", "mov", "webm", "avi", "mkv"];

/** Why the file cannot be sent, before sending it: the server checks its real kind again. */
export function videoProblem(file: { name: string; size: number }): "tooBig" | "wrongKind" | null {
  const ending = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!VIDEO_ENDINGS.includes(ending)) return "wrongKind";
  if (file.size > VIDEO_MAX_BYTES) return "tooBig";
  return null;
}

/** "MP4", "MOV" or "WEBM": the kind the video is kept as. */
export function videoKindLabel(mimeType: string | null, fileName: string) {
  if (mimeType === "video/quicktime") return "MOV";
  if (mimeType === "video/webm") return "WEBM";
  if (mimeType === "video/mp4") return "MP4";
  return (fileName.split(".").pop() ?? "").toUpperCase();
}

/** "1:30" */
export function videoLength(seconds: number | null) {
  if (seconds === null) return null;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

type WithVideo = { content: { video?: SavedVideo | null } };

/** Sends the video; the browser's reading of its length goes with it. */
export async function uploadVideo(
  token: string,
  id: string,
  file: File,
  durationSeconds: number | null,
): Promise<ApiResult<SavedVideo>> {
  const body = new FormData();
  if (durationSeconds !== null) body.append("durationSeconds", String(durationSeconds));
  body.append("file", file);
  const result = await apiRequest<WithVideo>(`/api/v1/content/${encodeURIComponent(id)}/video`, {
    token,
    method: "PUT",
    body,
  });
  if (!result.ok) return result;
  const video = result.data.content.video;
  return video ? { ok: true, data: video } : { ok: false, error: { kind: "server" } };
}

/** The lesson's video as it is now (while an AVI or MKV is being made ready). */
export async function videoOf(token: string, id: string): Promise<ApiResult<SavedVideo | null>> {
  const result = await apiRequest<WithVideo>(`/api/v1/content/${encodeURIComponent(id)}`, {
    token,
  });
  return result.ok ? { ok: true, data: result.data.content.video ?? null } : result;
}
