import { type Locale } from "@/i18n/config";
import { type ApiResult, apiRequest } from "@/lib/api/client";

// The teacher's side of the API (BE-08, BE-09, BE-10): their weekly hours, the weekly lessons
// parents booked with them, and the Quran recitations the checker was not sure about. A teacher
// only ever sees the children assigned to them, and only a few fields of each. Times are "HH:MM"
// in the family time zone the API sends with them. Only the fields the screens use.

const BASE = "/api/v1/teacher";

/** 0 = Sunday ... 6 = Saturday, as the API counts. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** When the teacher teaches each week: from `start` to `end` ("24:00" is the end of the day). */
export type TeachingWindow = { weekday: Weekday; start: string; end: string };

/** A weekly lesson that is on, as the API sends it. */
type Booking = {
  id: string;
  teacherId: string;
  childId: string;
  weekday: Weekday;
  start: string;
  end: string;
  minutes: number;
  timeZone: string;
};

/** What a teacher sees of a child: never the date of birth, photo or family. */
export type TeacherChild = { id: string; name: string; nickname?: string };

/** The teacher's weekly hours. */
export type Availability = { timeZone: string; windows: TeachingWindow[] };

/** A weekly lesson with one of the teacher's children. */
export type TeacherBooking = Booking & { child?: TeacherChild };

/**
 * Why a note was made: an ayah the checker was not sure about, an ayah the child moved on from after
 * three wrong or unclear tries (with a wrong one, or every one unclear), a sample or a session cut
 * short.
 */
export type NoteSource =
  "uncertain_ayah" | "retry_limit" | "unclear_audio" | "review_sample" | "incomplete_session";

/** The notes with a recording the child and the parent wait on: the teacher's "Waiting" list. */
export const WAITING_SOURCES: NoteSource[] = ["uncertain_ayah", "retry_limit"];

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
  childId: string;
  source: NoteSource;
  surah: number;
  ayah: number;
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

type ApiChild = { id: string; name: string; nickname: string | null };

type ApiNote = Omit<TeacherNote, "decision" | "decidedAt" | "child" | "hasRecording"> & {
  attemptId: string | null;
  decision: NoteDecision | null;
  decidedAt: string | null;
  child?: ApiChild | null;
};

export function toChild({ id, name, nickname }: ApiChild): TeacherChild {
  return nickname ? { id, name, nickname } : { id, name };
}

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
  };
}

function toBooking(booking: Booking & { child?: ApiChild | null }): TeacherBooking {
  const { id, teacherId, childId, weekday, start, end, minutes, timeZone } = booking;
  return {
    id,
    teacherId,
    childId,
    weekday,
    start,
    end,
    minutes,
    timeZone,
    ...(booking.child ? { child: toChild(booking.child) } : {}),
  };
}

/** The teacher's weekly hours (GET /api/v1/teacher/availability). */
export async function getAvailability(token: string): Promise<ApiResult<Availability>> {
  const result = await apiRequest<Availability>(`${BASE}/availability`, { token });
  return result.ok
    ? { ok: true, data: { timeZone: result.data.timeZone, windows: result.data.windows } }
    : result;
}

/** What saving the weekly hours came to. */
export type SaveAvailability =
  | { status: "saved"; availability: Availability }
  /** Some weekly lessons fall outside the new hours: the API kept the old ones. */
  | { status: "lessons-outside"; bookings: TeacherBooking[] }
  | { status: "failed" };

/** Reads the API's answer to saving the weekly hours. Pure, so it is easy to test. */
export function toSaveResult(result: ApiResult<Availability>): SaveAvailability {
  if (result.ok) {
    return {
      status: "saved",
      availability: { timeZone: result.data.timeZone, windows: result.data.windows },
    };
  }
  const bookings = result.error.body?.bookings;
  if (result.error.status === 409 && Array.isArray(bookings)) {
    return { status: "lessons-outside", bookings: (bookings as Booking[]).map(toBooking) };
  }
  return { status: "failed" };
}

/** Replaces the teacher's weekly hours (PUT /api/v1/teacher/availability). */
export async function saveAvailability(
  token: string,
  windows: TeachingWindow[],
): Promise<SaveAvailability> {
  const result = await apiRequest<Availability>(`${BASE}/availability`, {
    method: "PUT",
    token,
    body: { windows: windows.map(({ weekday, start, end }) => ({ weekday, start, end })) },
  });
  return toSaveResult(result);
}

/** The teacher's weekly lessons that are on (GET /api/v1/teacher/bookings). */
export async function listBookings(token: string): Promise<ApiResult<TeacherBooking[]>> {
  const result = await apiRequest<{ bookings: (Booking & { child?: ApiChild | null })[] }>(
    `${BASE}/bookings`,
    { token },
  );
  return result.ok ? { ok: true, data: result.data.bookings.map(toBooking) } : result;
}

/**
 * The teacher cancels one of their weekly lessons (PATCH /api/v1/teacher/bookings/:id/cancel), as
 * when they remove its hour. The API tells the parent. A lesson that is no longer on is not found.
 */
export async function cancelLesson(token: string, bookingId: string): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>(
    `${BASE}/bookings/${encodeURIComponent(bookingId)}/cancel`,
    { method: "PATCH", token },
  );
  return result.ok ? { ok: true, data: undefined } : result;
}

/** A lesson the teacher already had: its day ("YYYY-MM-DD"), its hours and its child. */
export type PastLesson = {
  bookingId: string;
  date: string;
  start: string;
  end: string;
  child?: TeacherChild;
};

type ApiPastLesson = Omit<PastLesson, "child"> & { child?: ApiChild | null };

/** Only the fields the Past list shows: who joined (`joined`) has no place in the design yet. */
export function toPastLesson({ bookingId, date, start, end, child }: ApiPastLesson): PastLesson {
  const lesson = { bookingId, date, start, end };
  return child ? { ...lesson, child: toChild(child) } : lesson;
}

/**
 * The teacher's lessons of the last 28 days that are over, newest first (GET
 * /api/v1/teacher/lessons/past). The API works them out from the weekly bookings.
 */
export async function listPastLessons(token: string): Promise<ApiResult<PastLesson[]>> {
  const result = await apiRequest<{ lessons: ApiPastLesson[] }>(`${BASE}/lessons/past`, {
    token,
  });
  return result.ok ? { ok: true, data: result.data.lessons.map(toPastLesson) } : result;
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

/** One note (GET /api/v1/teacher/notes/:id). */
export async function getNote(token: string, noteId: string): Promise<ApiResult<TeacherNote>> {
  const result = await apiRequest<{ note: ApiNote }>(
    `${BASE}/notes/${encodeURIComponent(noteId)}`,
    { token },
  );
  return result.ok ? { ok: true, data: toNote(result.data.note) } : result;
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
): Promise<DecideResult> {
  const result = await apiRequest<unknown>(`${BASE}/notes/${encodeURIComponent(noteId)}/decision`, {
    method: "POST",
    token,
    body: { decision },
  });
  return toDecideResult(result);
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

/**
 * The teacher's settings (GET and PATCH /api/v1/teacher/settings, Mousa's contract): the dashboard's
 * language, and the time zone of their hours and lessons, which only the platform sets for now. The
 * theme stays in the browser: the API refuses it.
 */
export type TeacherSettings = { locale: Locale; timeZone: string };

type SettingsResponse = { settings: TeacherSettings };

/** Only the fields the screen uses. */
export function toSettings({ locale, timeZone }: TeacherSettings): TeacherSettings {
  return { locale, timeZone };
}

export async function getSettings(token: string): Promise<ApiResult<TeacherSettings>> {
  const result = await apiRequest<SettingsResponse>(`${BASE}/settings`, { token });
  return result.ok ? { ok: true, data: toSettings(result.data.settings) } : result;
}

/** Saves the dashboard's language (PATCH sends only what changes). */
export async function saveLocale(
  token: string,
  locale: Locale,
): Promise<ApiResult<TeacherSettings>> {
  const result = await apiRequest<SettingsResponse>(`${BASE}/settings`, {
    method: "PATCH",
    token,
    body: { locale },
  });
  return result.ok ? { ok: true, data: toSettings(result.data.settings) } : result;
}
