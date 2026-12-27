import { type ApiResult, apiDownload, apiRequest } from "@/shared/api/client";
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

/**
 * One question with two to four choices in both languages. `at` is the second of the video where it
 * is asked; null asks it after the video.
 */
export type Question = {
  key: number;
  prompt: Words;
  choices: Words[];
  answer: number;
  at: number | null;
};

/** A new question shows three choices; the author can add a fourth or take one away. */
const NEW_CHOICES = 3;
export const FEWEST_CHOICES = 2;
export const MOST_CHOICES = 4;
/** The API keeps up to 30 questions. */
export const MOST_QUESTIONS = 30;

/** The mission the child gets once they finish the lesson. */
export type LessonMission = { on: boolean; title: Words; does: Words };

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
  mission: LessonMission;
};

/** No words in either language. */
const noWords = (): Words => ({ en: "", ar: "" });

/** A new question with empty choices. */
export const newQuestion = (key: number, at: number | null = null): Question => ({
  key,
  prompt: noWords(),
  choices: Array.from({ length: NEW_CHOICES }, noWords),
  answer: 0,
  at,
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
  mission: { on: false, title: noWords(), does: noWords() },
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
  "missionTitle",
  "missionArabicTitle",
  "missionDoes",
  "missionArabicDoes",
  "video",
] as const;
export type PlanetMissing = (typeof PLANET_MISSING)[number];

/** Whether nothing is written. */
const blank = (text: string) => text.trim() === "";
/** Whether both languages are written. */
const whole = (words: Words) => !blank(words.en) && !blank(words.ar);

/** Whether neither language is written. */
const empty = (words: Words) => blank(words.en) && blank(words.ar);

/** Nothing written in it yet. */
export const questionBlank = (question: Question) =>
  empty(question.prompt) && question.choices.every(empty);

/** Whether the question has its prompt, two choices and its answer, in both languages. */
export function questionDone(question: Question) {
  const written = question.choices.filter((choice) => !empty(choice));
  const answer = question.choices[question.answer];
  return (
    whole(question.prompt) &&
    written.length >= FEWEST_CHOICES &&
    written.every(whole) &&
    answer !== undefined &&
    whole(answer)
  );
}

/** Children get the questions of the video by their moment, then the ones after it. */
export const inOrder = (questions: readonly Question[]) =>
  [...questions].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || 0);

/** Takes a choice away and keeps the correct answer on the choice it was on. */
export function withoutChoice(question: Question, place: number): Question {
  const answer = question.answer > place ? question.answer - 1 : question.answer;
  const choices = question.choices.filter((_, at) => at !== place);
  return { ...question, choices, answer: Math.min(answer, choices.length - 1) };
}

/** What the lesson still needs before its review. */
export function planetProblems(form: PlanetForm, planet: Planet, videoBusy = false) {
  // The video is optional, but one that is uploading must finish first
  const faith = planet === "faith";
  const { mission } = form;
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
    missionTitle: mission.on && blank(mission.title.en),
    missionArabicTitle: mission.on && blank(mission.title.ar),
    missionDoes: mission.on && blank(mission.does.en),
    missionArabicDoes: mission.on && blank(mission.does.ar),
    video: videoBusy,
  };
  return PLANET_MISSING.filter((key) => missing[key]);
}

/** What a draft needs: the API keeps nothing without an English title. */
export const planetDraftProblems = (form: PlanetForm): PlanetMissing[] =>
  blank(form.title) ? ["title"] : [];

/** The choices' codes: older lessons can have up to six. */
const LETTERS = "abcdef";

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
          questions: inOrder(form.questions).map((question, index) => {
            const written = question.choices.filter((choice) => !empty(choice));
            const answer = question.choices[question.answer];
            return {
              code: `q${index + 1}`,
              prompt: trimmed(question.prompt),
              choices: written.map((choice, place) => ({
                code: LETTERS[place],
                label: trimmed(choice),
              })),
              answer: LETTERS[answer ? written.indexOf(answer) : 0],
              ...(question.at === null ? {} : { at: question.at }),
            };
          }),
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
    mission: form.mission.on
      ? { title: words(form.mission.title), task: words(form.mission.does) }
      : null,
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

/** Saves the lesson as a draft: makes it the first time, then changes it. */
export const savePlanet = (
  token: string,
  form: PlanetForm,
  planet: Planet,
  id: string | null,
  moved = false,
) => {
  // A lesson moved from the other planet loses that planet's card
  const oldCard = planet === "faith" ? "manners" : "faith";
  return saveContent(token, { ...planetBody(form, planet), ...(moved && { [oldCard]: null }) }, id);
};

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

/** The saved video, to watch it again. It needs the token, so it is fetched whole. */
export async function savedVideo(token: string, id: string): Promise<ApiResult<Blob>> {
  const result = await apiDownload(`/api/v1/content/${encodeURIComponent(id)}/media`, token);
  return result.ok ? { ok: true, data: result.data.blob } : result;
}

/** The lesson's video as it is now (while an AVI or MKV is being made ready). */
export async function videoOf(token: string, id: string): Promise<ApiResult<SavedVideo | null>> {
  const result = await apiRequest<WithVideo>(`/api/v1/content/${encodeURIComponent(id)}`, {
    token,
  });
  return result.ok ? { ok: true, data: result.data.content.video ?? null } : result;
}
