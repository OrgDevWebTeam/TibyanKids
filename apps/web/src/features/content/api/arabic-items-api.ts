import { type ApiResult, apiDownload, apiRequest } from "@/shared/api/client";

// The content admin's own Arabic items (docs/contracts/arabic-items.md) and their voice
// (docs/contracts/arabic-voice.md): /api/v1/content/arabic-items. The app's own items are listed to
// read and choose from, and cannot change. A word or sentence reaches children once its voice is
// approved, a letter once its name and its sound are recorded, a letter question with its letter.

export type ArabicItemKind = "letter" | "word" | "sentence" | "letterQuestion";
export type Text = { ar: string; en: string };
export type Choice = Text & { id: string };
export type Question = { choices: Choice[]; answer: string };

export type LetterContent = { letter: string; name: Text };
export type WordContent = { word: string; meaning: Text; question?: Question };
export type SentenceContent = { sentence: string; gap: number; wordCode: string; en: string };
export type LetterQuestionContent = Question & { letterCode: string; prompt: Text };
export type ItemContent = LetterContent | WordContent | SentenceContent | LetterQuestionContent;

/** The letter's name ("hamza"), or the sound it makes ("a"). */
export type LetterRecording = "name" | "sound";

export type ArabicItem = {
  code: string;
  kind: ArabicItemKind;
  content: ItemContent;
  voice: { text: string; approvedAt: string } | null;
  /** A letter's: whether each was uploaded. */
  recordings?: Record<LetterRecording, boolean>;
  ready: boolean;
  updatedAt: string;
};

export type BuiltIn = {
  letters: { code: string; letter: string; name: Text }[];
  words: { code: string; word: string; meaning: Text }[];
  sentences: SentenceContent[];
};

export type VoiceTake = { seed: number; heardRight: boolean | null; audioUrl: string };

const ITEMS = "/api/v1/content/arabic-items";

/** Reads the letters, words and questions. */
export function listArabicItems(
  token: string,
): Promise<ApiResult<{ builtIn: BuiltIn; items: ArabicItem[] }>> {
  return apiRequest(ITEMS, { token });
}

/** Adds an item. */
export function createArabicItem(
  token: string,
  kind: ArabicItemKind,
  content: ItemContent,
): Promise<ApiResult<{ item: ArabicItem }>> {
  return apiRequest(ITEMS, { method: "POST", token, body: { kind, content } });
}

/** Changes an item. */
export function updateArabicItem(
  token: string,
  code: string,
  content: ItemContent,
): Promise<ApiResult<{ item: ArabicItem }>> {
  return apiRequest(`${ITEMS}/${code}`, { method: "PUT", token, body: { content } });
}

/** Removes an item. */
export function deleteArabicItem(token: string, code: string): Promise<ApiResult<unknown>> {
  return apiRequest(`${ITEMS}/${code}`, { method: "DELETE", token });
}

type Takes = { text: string; takes: VoiceTake[] };

/** Reads the voices made for an item. */
export function listVoiceTakes(token: string, code: string): Promise<ApiResult<Takes>> {
  return apiRequest(`${ITEMS}/${code}/voice-takes`, { token });
}

/** Makes new voices for an item. */
export function makeVoiceTakes(token: string, code: string): Promise<ApiResult<Takes>> {
  return apiRequest(`${ITEMS}/${code}/voice-takes`, { method: "POST", token });
}

/** Chooses the voice that children hear. */
export function approveVoice(
  token: string,
  code: string,
  seed: number,
): Promise<ApiResult<unknown>> {
  return apiRequest(`${ITEMS}/${code}/voice`, { method: "PUT", token, body: { seed } });
}

/** The address of a letter's recording. */
const recordingPath = (code: string, kind: LetterRecording) =>
  `${ITEMS}/${code}/recordings/${kind}`;

/** The letter's name or sound, in place of the last one. */
export function uploadLetterRecording(
  token: string,
  code: string,
  kind: LetterRecording,
  file: File,
): Promise<ApiResult<{ item: ArabicItem }>> {
  const body = new FormData();
  body.set("audio", file);
  return apiRequest(recordingPath(code, kind), { method: "PUT", token, body });
}

/** The recording to listen to, as a blob's address: it needs the sign-in. */
export async function letterRecording(token: string, code: string, kind: LetterRecording) {
  const result = await apiDownload(recordingPath(code, kind), token);
  return result.ok ? URL.createObjectURL(result.data.blob) : null;
}

/** What an item still needs before children get it, or null. */
export function needOf(item: ArabicItem): "recordings" | "voice" | "other" | null {
  if (item.ready) return null;
  if (item.kind === "letter") return "recordings";
  // With its voice, a word waits for one of its letters and a sentence for its word
  return item.voice || item.kind === "letterQuestion" ? "other" : "voice";
}

/** A take's audio (it needs the sign-in, so it is fetched, then played from the blob). */
export async function takeAudio(token: string, take: VoiceTake): Promise<string | null> {
  const result = await apiDownload(take.audioUrl, token);
  return result.ok ? URL.createObjectURL(result.data.blob) : null;
}

/** The text children read of an item: its word or sentence; a letter question has none. */
export function spokenText(item: Pick<ArabicItem, "kind" | "content">): string | null {
  if (item.kind === "word") return (item.content as WordContent).word;
  if (item.kind === "sentence") return (item.content as SentenceContent).sentence;
  return null;
}

/** The ids of the choices, in order: a, b, c… */
export const choiceId = (index: number) => String.fromCharCode(97 + index);

/** The choices with their ids written again in order, after one was added or removed. */
export function renumbered(choices: Text[]): Choice[] {
  return choices.map((choice, index) => ({ ar: choice.ar, en: choice.en, id: choiceId(index) }));
}

/** A new, empty item's content. */
export function emptyContent(kind: ArabicItemKind): ItemContent {
  const choices = renumbered([
    { ar: "", en: "" },
    { ar: "", en: "" },
  ]);
  if (kind === "letter") return { letter: "", name: { ar: "", en: "" } };
  if (kind === "word") return { word: "", meaning: { ar: "", en: "" } };
  if (kind === "sentence") return { sentence: "", gap: 0, wordCode: "", en: "" };
  return { letterCode: "", prompt: { ar: "", en: "" }, choices, answer: "a" };
}

/** The API's 400 message, which says what does not fit ("W-X: no letter ة"), or null. */
export function refusal(result: ApiResult<unknown>): string | null {
  if (result.ok || result.error.status !== 400) return null;
  const message = result.error.body?.message;
  const errors = result.error.body?.errors;
  if (Array.isArray(errors) && errors.length > 0) {
    return errors
      .map((error) => (error as { field?: string; message?: string }).field ?? "")
      .filter(Boolean)
      .join(", ");
  }
  return typeof message === "string" ? message : null;
}
