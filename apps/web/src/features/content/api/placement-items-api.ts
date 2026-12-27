import { type ApiResult, apiRequest } from "@/shared/api/client";

// The questions of the placement test, for the content team and the reviewers
// (docs/contracts/placement-items.md): /api/v1/placement-items. Content admins write them, reviewers
// approve them, and publishing or archiving one makes the next release of the bank children get.

export const PLACEMENT_AGE_BANDS = ["6-8", "9-11", "12-14"] as const;
export type PlacementAgeBand = (typeof PLACEMENT_AGE_BANDS)[number];

export const PLACEMENT_STATUSES = [
  "draft",
  "in_review",
  "approved",
  "rejected",
  "published",
  "archived",
] as const;
export type PlacementStatus = (typeof PLACEMENT_STATUSES)[number];

export type PlacementType = "question" | "passage" | "reading_prompt";
export type PlacementTrackName = "arabic" | "quran";
export const PLACEMENT_STEPS = ["letters", "words", "reading", "quran_circle", "passage"] as const;
export type PlacementStepName = (typeof PLACEMENT_STEPS)[number];
export type PlacementDifficulty = "easy" | "hard" | "spare";

/** The code of the one reading prompt. */
export const READING_PROMPT_CODE = "READING-PROMPT";
/** What a code may be: 1 to 40 capital letters, digits or "-". */
export const PLACEMENT_CODE = /^[A-Z0-9-]{1,40}$/;
/** The longest approval or rejection note. */
export const PLACEMENT_NOTE_MAX = 500;

export type Words = { ar: string; en: string };
export type Choice = Words & { id: string };
export type Person = { id: string; name: string } | null;

/** A question's body, as placement_items.json writes it, without its code. */
export type QuestionBody = {
  track: PlacementTrackName;
  kind: "choice" | "listen_choice" | "read_word";
  step: Exclude<PlacementStepName, "passage">;
  difficulty: PlacementDifficulty;
  ageBands: PlacementAgeBand[];
  prompt: Words;
  /** The word or letters an Arabic choice question is about. */
  text?: string;
  choices?: Choice[];
  answer?: string;
  letterAudio?: { code: string; kind: "name" | "sound" };
  /** The word to read aloud. */
  expected?: string;
  ayah?: { surah: number; ayah: number };
};

/** Ayat read aloud one after the other. `qalqala`: its words with a qalqala, for the reviewers. */
export type PassageBody = { surah: number; ayat: number[]; qalqala: string[]; phase: number };

export type PlacementBody = QuestionBody | PassageBody | Words;

/** An approval given outside the app, by someone with no account (the seed's). */
export type SignOff = { by: string; method: string; recordedBy: string; date: string };

/** One version of an item. */
export type PlacementVersion = {
  id: string;
  code: string;
  type: PlacementType;
  version: number;
  status: PlacementStatus;
  track: PlacementTrackName | null;
  kind: string | null;
  step: PlacementStepName | null;
  difficulty: PlacementDifficulty | null;
  ageBands: PlacementAgeBand[];
  ayat: { surah: number; ayah: number }[];
  body: PlacementBody;
  rootId: string;
  previousVersion: string | null;
  approval: { by: Person; at: string | null; note: string | null } | null;
  signOff: SignOff | null;
  rejection: { notes: string[]; by: Person; at: string } | null;
  createdBy: Person;
  updatedBy: Person;
  publishedBy: Person;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
};

/** A row of the list: the version being worked on, else the published one. */
export type PlacementRow = PlacementVersion & {
  published: { id: string; version: number } | null;
  working: { id: string; version: number; status: PlacementStatus } | null;
  /** Whether children get the published version; null with none (v1.1, a reviewer's switch). */
  active: boolean | null;
};

/** Why the bank, or one version, cannot go on. Show your own text for a known `code`. */
export type BankProblem = {
  code: string;
  field?: string | null;
  message: string;
  itemCode?: string;
  codes?: string[];
  track?: PlacementTrackName;
  step?: PlacementStepName;
  kind?: string;
  difficulty?: PlacementDifficulty;
  ageBand?: PlacementAgeBand;
  need?: number;
  have?: number;
  surah?: number;
  ayah?: number;
};

export type BankHealth = {
  release: { id: string; number: number; reason: string; createdAt: string; items: number };
  problems: BankProblem[];
  counts: Record<PlacementStatus, number>;
};

export type ReferenceAyah = {
  surah: number;
  ayah: number;
  surahName: Words;
  text: string;
  words: { position: number; text: string }[];
  usedBy: { id: string; code: string; type: PlacementType; status: PlacementStatus }[];
};

export type LetterOption = { code: string; letter: string; name: Words; hasAudio: boolean };

export type HistoryEvent = {
  id: string;
  action: string;
  at: string;
  version: number | null;
  by: Person;
  role: string | null;
  fields: string[];
};

export type ItemProblems = {
  submit: BankProblem[];
  publish: BankProblem[];
  archive: BankProblem[];
};

export type PlacementFilters = {
  type?: PlacementType;
  track?: PlacementTrackName;
  step?: PlacementStepName;
  ageBand?: PlacementAgeBand;
  status?: PlacementStatus;
  q?: string;
};

const ITEMS = "/api/v1/placement-items";

/** The list's query string: the filters that are set, in a fixed order. */
export function filterQuery(filters: PlacementFilters): string {
  const query = new URLSearchParams();
  for (const key of ["type", "track", "step", "ageBand", "status", "q"] as const) {
    const value = filters[key]?.trim();
    if (value) query.set(key, value);
  }
  const text = query.toString();
  return text ? "?" + text : "";
}

/** Reads the placement items that fit. */
export const listPlacementItems = (
  token: string,
  filters: PlacementFilters = {},
): Promise<ApiResult<{ items: PlacementRow[] }>> =>
  apiRequest(ITEMS + filterQuery(filters), { token });

/** Reads whether each level has enough questions. */
export const bankHealth = (token: string): Promise<ApiResult<BankHealth>> =>
  apiRequest(ITEMS + "/health", { token });

/** Reads the ayat a question can use. */
export const referenceAyat = (token: string): Promise<ApiResult<{ ayat: ReferenceAyah[] }>> =>
  apiRequest(ITEMS + "/ayat", { token });

/** Reads the letters a question can use. */
export const placementLetters = (
  token: string,
): Promise<ApiResult<{ recordings: boolean; letters: LetterOption[] }>> =>
  apiRequest(ITEMS + "/letters", { token });

/** Reads one version of an item. */
export const loadPlacementItem = (
  token: string,
  id: string,
): Promise<ApiResult<{ item: PlacementVersion }>> => apiRequest(`${ITEMS}/${id}`, { token });

/** Reads every version of an item. */
export const placementVersions = (
  token: string,
  id: string,
): Promise<ApiResult<{ versions: PlacementVersion[] }>> =>
  apiRequest(`${ITEMS}/${id}/versions`, { token });

/** Reads what happened to an item. */
export const placementHistory = (
  token: string,
  id: string,
  before?: string,
): Promise<ApiResult<{ events: HistoryEvent[]; next: string | null }>> =>
  apiRequest(`${ITEMS}/${id}/history${before ? "?before=" + encodeURIComponent(before) : ""}`, {
    token,
  });

/** The item as the child's app gets it: `T` is the child's item (features/placement). */
export const placementPreview = <T>(
  token: string,
  id: string,
): Promise<ApiResult<{ preview: T[] }>> => apiRequest(`${ITEMS}/${id}/preview`, { token });

/** Reads what still keeps an item from its review. */
export const placementProblems = (token: string, id: string): Promise<ApiResult<ItemProblems>> =>
  apiRequest(`${ITEMS}/${id}/problems`, { token });

/** Adds an item. */
export const createPlacementItem = (
  token: string,
  item: { type: PlacementType; code: string; body: PlacementBody },
): Promise<ApiResult<{ item: PlacementVersion }>> =>
  apiRequest(ITEMS, { method: "POST", token, body: item });

/** Saves an item. */
export const savePlacementItem = (
  token: string,
  id: string,
  body: PlacementBody,
): Promise<ApiResult<{ item: PlacementVersion }>> =>
  apiRequest(`${ITEMS}/${id}`, { method: "PATCH", token, body: { body } });

/** Starts a new version of an item. */
export const newPlacementVersion = (
  token: string,
  id: string,
): Promise<ApiResult<{ item: PlacementVersion }>> =>
  apiRequest(`${ITEMS}/${id}/versions`, { method: "POST", token });

/** The steps of the review that take no text. */
export type PlacementMove = "submit-review" | "withdraw" | "publish";

/** Moves an item to its next state. */
export const movePlacementItem = (
  token: string,
  id: string,
  move: PlacementMove,
): Promise<ApiResult<{ item: PlacementVersion }>> =>
  apiRequest(`${ITEMS}/${id}/${move}`, { method: "PATCH", token });

/** Approves an item. */
export const approvePlacementItem = (
  token: string,
  id: string,
  note: string,
): Promise<ApiResult<{ item: PlacementVersion }>> =>
  apiRequest(`${ITEMS}/${id}/approve`, {
    method: "PATCH",
    token,
    body: note.trim() ? { note: note.trim() } : {},
  });

/** Sends an item back with notes. */
export const rejectPlacementItem = (
  token: string,
  id: string,
  notes: string[],
): Promise<ApiResult<{ item: PlacementVersion }>> =>
  apiRequest(`${ITEMS}/${id}/reject`, { method: "PATCH", token, body: { notes } });

/** PUT /placement-items/order: every code in the order children get them (v1.1). */
export const savePlacementOrder = (
  token: string,
  codes: string[],
): Promise<ApiResult<{ codes: string[] }>> =>
  apiRequest(`${ITEMS}/order`, { token, method: "PUT", body: { codes } });

/** PATCH /placement-items/:id/active: the reviewer's switch (v1.1). 409 with the bank's problems. */
export const setPlacementActive = (
  token: string,
  id: string,
  active: boolean,
): Promise<ApiResult<{ item: PlacementVersion & { active: boolean } }>> =>
  apiRequest(`${ITEMS}/${id}/active`, { token, method: "PATCH", body: { active } });

/** Puts an item away. */
export const archivePlacementItem = (
  token: string,
  id: string,
): Promise<ApiResult<{ item: PlacementVersion }>> =>
  apiRequest(`${ITEMS}/${id}`, { method: "DELETE", token });

/** A 400's errors, by field ("body.choices.1.ar"). */
export function fieldErrors(body: Record<string, unknown> | undefined): Record<string, string> {
  const errors = Array.isArray(body?.errors) ? body.errors : [];
  const found: Record<string, string> = {};
  for (const error of errors as { field?: unknown; message?: unknown }[]) {
    if (typeof error.field === "string" && typeof error.message === "string") {
      found[error.field] ??= error.message;
    }
  }
  return found;
}

/** A 409's problems: what stops it. */
export function problemsIn(body: Record<string, unknown> | undefined): BankProblem[] {
  return Array.isArray(body?.problems) ? (body.problems as BankProblem[]) : [];
}

/** Who wrote or edited a version: they may not approve it (the API checks it too). */
export const wroteIt = (version: PlacementVersion, userId: string | undefined) =>
  !!userId && [version.createdBy?.id, version.updatedBy?.id].includes(userId);
