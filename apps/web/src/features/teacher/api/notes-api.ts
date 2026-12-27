import { type ApiResult, apiDownload, apiRequest } from "@/shared/api/client";
import { BASE, type TeacherChild, type ApiChild, toChild } from "./teacher-api";

/**
 * Why a note was made: an ayah the checker was not sure about, an ayah the child moved on from after
 * three wrong or unclear tries (with a wrong one, or every one unclear), a sample or a session cut
 * short.
 */
export type NoteSource =
  | "uncertain_ayah"
  | "retry_limit"
  | "unclear_audio"
  | "review_sample"
  | "incomplete_session"
  // An Arabic word or sentence read three times with no right reading
  | "unsure_reading"
  | "reading_limit";

/** The notes with a recording the child and the parent wait on: the teacher's "Waiting" list. */
export const WAITING_SOURCES: NoteSource[] = [
  "uncertain_ayah",
  "retry_limit",
  "unsure_reading",
  "reading_limit",
];

/** The Arabic word or sentence a child read aloud. */
export type Reading = { stage: "words" | "sentences"; text: string | null };

/**
 * The notes with no recording to judge, which the teacher only marks "noted": every recording of an
 * ayah was unclear, or a session ran out of time. The "To note" list.
 */
export const NOTED_ONLY_SOURCES: NoteSource[] = ["unclear_audio", "incomplete_session"];

/** How many notes of these kinds are open, from the open notes of each kind. */
const openCount = (open: NoteList["open"], sources: NoteSource[]) =>
  sources.reduce((sum, source) => sum + (open[source] ?? 0), 0);

/** How many notes wait on the teacher, from the open notes of each kind. */
export const waitingCount = (open: NoteList["open"]) => openCount(open, WAITING_SOURCES);

/** How many notes are there only to mark "noted". */
export const toNoteCount = (open: NoteList["open"]) => openCount(open, NOTED_ONLY_SOURCES);

export type NoteDecision = "correct" | "needs_practice" | "poor_audio" | "noted";

/** Something the teacher checks after a child's Quran session. */
export type TeacherNote = {
  id: string;
  /** Null, with no `child`: a child without a teacher, whom any teacher can review. */
  childId: string | null;
  source: NoteSource;
  /** Null for an Arabic reading, which has `reading` in their place. */
  surah: number | null;
  ayah: number | null;
  reading?: Reading;
  status: "open" | "closed";
  decision?: NoteDecision;
  /** The answers the API takes for this note. */
  decisions: NoteDecision[];
  /** Whether there is a recording to ask a link for. */
  hasRecording: boolean;
  /** ISO time. */
  createdAt: string;
  decidedAt?: string;
  child?: TeacherChild;
};

/** The notes of one status, and how many are open of each kind (for the tabs). */
export type NoteList = { open: Partial<Record<NoteSource, number>>; notes: TeacherNote[] };

type ApiNote = Omit<
  TeacherNote,
  "decision" | "decidedAt" | "child" | "hasRecording" | "reading"
> & {
  attemptId: string | null;
  reading?: Reading | null;
  decision: NoteDecision | null;
  decidedAt: string | null;
  child?: ApiChild | null;
};

export function toNote(note: ApiNote): TeacherNote {
  const { id, childId, source, surah, ayah, status, decisions, createdAt } = note;
  return {
    id,
    childId,
    source,
    surah,
    ayah,
    status,
    decisions,
    hasRecording: note.attemptId !== null,
    createdAt,
    ...(note.decision ? { decision: note.decision } : {}),
    ...(note.decidedAt ? { decidedAt: note.decidedAt } : {}),
    ...(note.child ? { child: toChild(note.child) } : {}),
    ...(note.reading ? { reading: note.reading } : {}),
  };
}

/** The teacher's notes of one status, optionally of some kinds (GET /api/v1/teacher/notes). */
export async function listNotes(
  token: string,
  { status, source }: { status: "open" | "closed"; source?: NoteSource[] },
): Promise<ApiResult<NoteList>> {
  const query = new URLSearchParams({ status, ...(source ? { source: source.join(",") } : {}) });
  const result = await apiRequest<{ open: NoteList["open"]; notes: ApiNote[] }>(
    `${BASE}/notes?${query}`,
    { token },
  );
  return result.ok
    ? { ok: true, data: { open: result.data.open, notes: result.data.notes.map(toNote) } }
    : result;
}

/** How the AI (or later a teacher) judged one recited ayah. */
export type AttemptDecision = "accepted" | "error" | "uncertain" | "poor_audio";

/** What the AI found in one word of the recitation: codes and numbers only, never its text. */
export type NoteFinding = { wordIndex: number; code: string; confidence: number };

/** One of the child's earlier tries of the same ayah, newest first. */
export type EarlierAttempt = { at: string; decision: AttemptDecision | null; flags: number };

/** One note with what the recitation review shows about it (GET /teacher/notes/:id). */
export type NoteDetail = TeacherNote & {
  aiDecision: AttemptDecision | null;
  /** False when the AI service failed and nothing was checked; null with no recording. */
  aiChecked: boolean | null;
  level: "beginner" | "intermediate" | "advanced" | null;
  findings: NoteFinding[];
  earlierAttempts: EarlierAttempt[];
  /** What the teacher wrote to the parent with the decision. */
  comment: string | null;
  /** What the teacher said to the parent; not `available` once it was deleted (14 days). */
  voice: { available: boolean } | null;
};

type ApiNoteDetail = ApiNote & {
  aiDecision?: AttemptDecision | null;
  aiChecked?: boolean | null;
  level?: NoteDetail["level"];
  findings?: NoteFinding[];
  earlierAttempts?: { at: string; decision: AttemptDecision | null; findings: unknown[] }[];
  comment?: string | null;
  voice?: { available: boolean } | null;
};

/** Reads one note of GET /teacher/notes/:id. Pure, so it is easy to test. */
export function toNoteDetail(note: ApiNoteDetail): NoteDetail {
  return {
    ...toNote(note),
    aiDecision: note.aiDecision ?? null,
    aiChecked: note.aiChecked ?? null,
    level: note.level ?? null,
    findings: (note.findings ?? []).map(({ wordIndex, code, confidence }) => ({
      wordIndex,
      code,
      confidence,
    })),
    earlierAttempts: (note.earlierAttempts ?? []).map(({ at, decision, findings }) => ({
      at,
      decision,
      flags: findings.length,
    })),
    comment: note.comment ?? null,
    voice: note.voice ? { available: note.voice.available } : null,
  };
}

/** One note (GET /api/v1/teacher/notes/:id). */
export async function getNote(token: string, noteId: string): Promise<ApiResult<NoteDetail>> {
  const result = await apiRequest<{ note: ApiNoteDetail }>(
    `${BASE}/notes/${encodeURIComponent(noteId)}`,
    { token },
  );
  return result.ok ? { ok: true, data: toNoteDetail(result.data.note) } : result;
}

/**
 * The mistake codes a child keeps making (GET /teacher/children/:id, profile.repeatedErrors), for
 * the review's focus areas. Empty when the child has no profile yet.
 */
export async function repeatedErrorCodes(
  token: string,
  childId: string,
): Promise<ApiResult<string[]>> {
  const result = await apiRequest<{ profile: { repeatedErrors: { code: string }[] } | null }>(
    `${BASE}/children/${encodeURIComponent(childId)}`,
    { token },
  );
  return result.ok
    ? { ok: true, data: (result.data.profile?.repeatedErrors ?? []).map(({ code }) => code) }
    : result;
}

/** What deciding a note came to. */
export type DecideResult = "sent" | "already-closed" | "failed";

/** Reads the API's answer to a decision. Pure, so it is easy to test. */
export function toDecideResult(result: ApiResult<unknown>): DecideResult {
  if (result.ok) return "sent";
  // Another teacher (or another tab) decided it first.
  return result.error.status === 409 ? "already-closed" : "failed";
}

/** Decides and closes a note, once (POST /api/v1/teacher/notes/:id/decision). */
export async function decideNote(
  token: string,
  noteId: string,
  decision: NoteDecision,
  /** What the teacher writes to the parent; a blank one is not sent. */
  comment?: string,
  /** What the teacher says to the parent, with the text or in its place. */
  voice?: Blob,
): Promise<DecideResult> {
  const text = comment?.trim();
  const answer = text ? { decision, comment: text } : { decision };
  let form: FormData | undefined;
  if (voice) {
    form = new FormData();
    for (const [name, value] of Object.entries(answer)) form.set(name, value);
    form.set("audio", voice, "voice");
  }
  const result = await apiRequest<unknown>(`${BASE}/notes/${encodeURIComponent(noteId)}/decision`, {
    method: "POST",
    token,
    body: form ?? answer,
  });
  return toDecideResult(result);
}

/** The voice the teacher sent with a decision, to hear it again. */
export async function noteVoice(token: string, noteId: string): Promise<ApiResult<Blob>> {
  const result = await apiDownload(`${BASE}/notes/${encodeURIComponent(noteId)}/voice`, token);
  return result.ok ? { ok: true, data: result.data.blob } : result;
}

/**
 * The address of a note's recording, good for a few minutes (POST .../recording-link, then GET
 * /api/v1/recordings?token=). 404 while the platform keeps recordings away from teachers
 * (TEACHER_RECORDING_ACCESS) or the recording has expired.
 */
export async function recordingUrl(token: string, noteId: string): Promise<ApiResult<string>> {
  const result = await apiRequest<{ token: string }>(
    `${BASE}/notes/${encodeURIComponent(noteId)}/recording-link`,
    { method: "POST", token },
  );
  if (!result.ok) return result;
  const base = String(import.meta.env.VITE_API_BASE_URL ?? "");
  return {
    ok: true,
    data: `${base}/api/v1/recordings?${new URLSearchParams({ token: result.data.token })}`,
  };
}
