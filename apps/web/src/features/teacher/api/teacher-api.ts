import { type LevelName } from "@/shared/utils/levels";
import { type Locale } from "@/shared/i18n/config";
import { type ApiResult, apiDownload, apiRequest } from "@/shared/api/client";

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
  /** What the parent asked for when booking; null leaves the title to the teacher. */
  topic?: string | null;
  /** The titles the teacher set for coming dates. */
  topics?: { date: string; topic: string }[];
  /** The next lesson that will happen, with its title (the teacher's, else the parent's). */
  nextLesson?: {
    /** Names the lesson in the API's addresses. */
    date: string;
    /** The day it is on where the teacher is, when the API says it. */
    day?: string;
    startsAt: string;
    endsAt: string;
    topic: string | null;
  } | null;
  /** What the lesson teaches; null when the parent did not choose (a teacher of both). */
  subject?: Subject | null;
  /** The ayah the child repeated the same mistake on most often, or null. */
  biggestGap?: BiggestGap | null;
  /** The child's levels, for "Teacher sets title". */
  levels?: { quran: number | null; arabic: number | null };
  /** "pending": a parent's request the teacher has not accepted yet (Requests). */
  approval?: "pending" | "accepted";
  /** The title the teacher gave the session when accepting it. */
  title?: string | null;
  /** What the teacher told the parent when accepting it. */
  acceptNote?: string | null;
  /** What the parent wrote for the teacher when booking, or null. */
  parentNote?: string | null;
  /** "YYYY-MM-DD": the first lesson, the date the parent picked; null: from the booking on. */
  startsOn?: string | null;
  /** The parent asked for a time outside the teacher's weekly hours. */
  outsideHours?: boolean;
};

export type Subject = "quran" | "arabic";

/** Where the child keeps making the same mistake: the surah's names, the ayah, how often. */
export type BiggestGap = {
  surah: number;
  name: { en: string; ar: string } | null;
  ayah: number;
  count: number;
};

/** What a teacher sees of a child: never the date of birth, photo or family. */
export type TeacherChild = { id: string; name: string; nickname?: string };

/** The teacher's weekly hours. */
export type Availability = { timeZone: string; windows: TeachingWindow[] };

/** A weekly lesson with one of the teacher's children. */
export type TeacherBooking = Booking & {
  child?: TeacherChild;
  /** The lesson's Google Meet link ("https://meet.google.com/abc-defg-hij"), or null before one is saved. */
  meetingUrl: string | null;
};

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

type ApiChild = {
  id: string;
  name: string;
  nickname: string | null;
  quranLevel?: number | null;
  arabicLevel?: number | null;
};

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
    ...(note.reading ? { reading: note.reading } : {}),
  };
}

type ApiBooking = Booking & { child?: ApiChild | null; meetingUrl?: string | null };

function toBooking(booking: ApiBooking): TeacherBooking {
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
    topic: booking.topic ?? null,
    topics: (booking.topics ?? []).map(({ date, topic }) => ({ date, topic })),
    nextLesson: booking.nextLesson
      ? {
          date: booking.nextLesson.date,
          ...(booking.nextLesson.day ? { day: booking.nextLesson.day } : {}),
          startsAt: booking.nextLesson.startsAt,
          endsAt: booking.nextLesson.endsAt,
          topic: booking.nextLesson.topic ?? null,
        }
      : null,
    subject: booking.subject ?? null,
    biggestGap: booking.biggestGap
      ? {
          surah: booking.biggestGap.surah,
          name: booking.biggestGap.name ?? null,
          ayah: booking.biggestGap.ayah,
          count: booking.biggestGap.count,
        }
      : null,
    levels: {
      quran: booking.child?.quranLevel ?? null,
      arabic: booking.child?.arabicLevel ?? null,
    },
    meetingUrl: typeof booking.meetingUrl === "string" ? booking.meetingUrl : null,
    approval: booking.approval === "pending" ? "pending" : "accepted",
    title: booking.title ?? null,
    acceptNote: booking.acceptNote ?? null,
    parentNote: booking.parentNote ?? null,
    startsOn: booking.startsOn ?? null,
    outsideHours: booking.outsideHours === true,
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
    return { status: "lessons-outside", bookings: (bookings as ApiBooking[]).map(toBooking) };
  }
  return { status: "failed" };
}

/** Replaces the teacher's weekly hours (PUT /api/v1/teacher/availability). */
export async function saveAvailability(
  token: string,
  windows: TeachingWindow[],
  /** The zone the windows are in: the one the page showed. */
  timeZone: string,
): Promise<SaveAvailability> {
  const result = await apiRequest<Availability>(`${BASE}/availability`, {
    method: "PUT",
    token,
    body: {
      timeZone,
      windows: windows.map(({ weekday, start, end }) => ({ weekday, start, end })),
    },
  });
  return toSaveResult(result);
}

/** The teacher's weekly lessons that are on (GET /api/v1/teacher/bookings). */
export async function listBookings(token: string): Promise<ApiResult<TeacherBooking[]>> {
  const result = await apiRequest<{ bookings: ApiBooking[] }>(`${BASE}/bookings`, { token });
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

/** What the teacher gives when accepting a parent's request. */
export type AcceptRequest = { title: string; url: string; note: string | null };

/** What answering a request came to. */
export type AnswerRequest =
  | { status: "done" }
  /** Another lesson already uses this link: every lesson needs a link of its own. */
  | { status: "link-taken" }
  /** Someone answered it already, or it was cancelled meanwhile. */
  | { status: "gone" }
  | { status: "failed" };

/** Reads the API's answer to accepting or declining a request. Pure, so it is easy to test. */
export function toAnswerResult(result: ApiResult<unknown>): AnswerRequest {
  if (result.ok) return { status: "done" };
  if (result.error.status === 409) return { status: "link-taken" };
  if (result.error.status === 404) return { status: "gone" };
  return { status: "failed" };
}

/**
 * Accepts a parent's request with the session's title and its Google Meet link, and a note for the
 * parent (PATCH /api/v1/teacher/bookings/:id/accept). The parent is told.
 */
export async function acceptRequest(
  token: string,
  bookingId: string,
  answer: AcceptRequest,
): Promise<AnswerRequest> {
  const result = await apiRequest<unknown>(
    `${BASE}/bookings/${encodeURIComponent(bookingId)}/accept`,
    { method: "PATCH", token, body: answer },
  );
  return toAnswerResult(result);
}

/** Declines a parent's request (PATCH /api/v1/teacher/bookings/:id/decline): the time is free again. */
export async function declineRequest(token: string, bookingId: string): Promise<AnswerRequest> {
  const result = await apiRequest<unknown>(
    `${BASE}/bookings/${encodeURIComponent(bookingId)}/decline`,
    { method: "PATCH", token },
  );
  return toAnswerResult(result);
}

/** What saving a lesson's Google Meet link came to. */
export type SaveMeetingLink =
  | { status: "saved"; meetingUrl: string | null }
  /** Another lesson already uses this link: every lesson needs a link of its own. */
  | { status: "taken" }
  | { status: "failed" };

/** Reads the API's answer to saving a Meet link. Pure, so it is easy to test. */
export function toMeetingLinkResult(
  result: ApiResult<{ booking?: { meetingUrl?: string | null } }>,
): SaveMeetingLink {
  if (result.ok) {
    const url = result.data.booking?.meetingUrl;
    return { status: "saved", meetingUrl: typeof url === "string" ? url : null };
  }
  return result.error.status === 409 ? { status: "taken" } : { status: "failed" };
}

/**
 * Saves the Google Meet link of one of the teacher's weekly lessons
 * (PUT /api/v1/teacher/bookings/:id/meeting-link). The child and the parent see it from then on.
 */
export async function saveMeetingLink(
  token: string,
  bookingId: string,
  url: string,
): Promise<SaveMeetingLink> {
  const result = await apiRequest<{ booking?: { meetingUrl?: string | null } }>(
    `${BASE}/bookings/${encodeURIComponent(bookingId)}/meeting-link`,
    { method: "PUT", token, body: { url } },
  );
  return toMeetingLinkResult(result);
}

/** A lesson the teacher already had: its day ("YYYY-MM-DD"), its hours and its child. */
export type PastLesson = {
  bookingId: string;
  /** Names the lesson in the API's addresses. */
  date: string;
  /** The day it was on where the teacher is, when the API says it. */
  day?: string;
  start: string;
  end: string;
  /** The lesson's title, or null. */
  topic: string | null;
  /** What the lesson teaches, or null. */
  subject: Subject | null;
  /** The teacher's note to the parent about this lesson, also a draft, or null (No note yet). */
  note: LessonNote | null;
  /** The parent replied and the teacher has not read it yet (New reply). */
  newReply: boolean;
  /** The video the teacher uploaded of this lesson, which only the parent can watch, or null. */
  recording: SessionRecording | null;
  child?: TeacherChild;
};

/** The video the teacher uploaded of a lesson (the same as SessionRecording of recording-api). */
export type SessionRecording = {
  bytes: number;
  contentType: string;
  uploadedAt: string;
  /** When the platform deletes it. */
  expiresAt: string;
  submitted: boolean;
};

/**
 * A teacher's note to the parent about one lesson (SessionNote, Osama's #216), with the parent's one
 * reply and when the teacher read it.
 */
export type LessonNote = {
  id: string;
  text: string;
  createdAt: string;
  /** False while it is the teacher's draft: they can edit it, and the parent does not see it. */
  submitted: boolean;
  reply: { text: string; createdAt: string } | null;
  replyReadAt: string | null;
};

export type ApiLessonNote = {
  id: string;
  text?: string | null;
  createdAt: string;
  submitted?: boolean;
  reply?: { text?: string | null; createdAt: string } | null;
  replyReadAt?: string | null;
};

export const toLessonNote = (note: ApiLessonNote): LessonNote => ({
  id: note.id,
  text: typeof note.text === "string" ? note.text : "",
  createdAt: note.createdAt,
  submitted: note.submitted !== false,
  reply: note.reply
    ? {
        text: typeof note.reply.text === "string" ? note.reply.text : "",
        createdAt: note.reply.createdAt,
      }
    : null,
  replyReadAt: note.replyReadAt ?? null,
});

/** "New reply": the parent replied and the teacher has not read it. */
export const hasNewReply = (note: LessonNote | null): boolean =>
  Boolean(note?.reply) && note?.replyReadAt === null;

type ApiPastLesson = Omit<
  PastLesson,
  "child" | "topic" | "subject" | "note" | "newReply" | "recording"
> & {
  recording?: SessionRecording | null;
  topic?: string | null;
  subject?: Subject | null;
  note?: ApiLessonNote | null;
  child?: ApiChild | null;
};

/** Only the fields the Past screens show: who joined (`joined`) has no place in the design. */
export function toPastLesson(api: ApiPastLesson): PastLesson {
  const { bookingId, date, start, end, child } = api;
  const note = api.note ? toLessonNote(api.note) : null;
  const lesson = {
    bookingId,
    date,
    ...(api.day ? { day: api.day } : {}),
    start,
    end,
    topic: api.topic ?? null,
    subject: api.subject ?? null,
    note,
    newReply: hasNewReply(note),
    recording: api.recording ?? null,
  };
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

/** A lesson on the teacher's home: a weekly one-to-one lesson, or a group session. */
export type DashboardSession = {
  kind: "one_to_one" | "group";
  /** The booking, or the group session. */
  id: string;
  /** "YYYY-MM-DD" in the dashboard's time zone. */
  date: string;
  start: string;
  end: string;
  /** One-to-one: the lesson's topic, if any. Group: the session's title. */
  topic: string | null;
  child?: TeacherChild;
};

/** A recitation waiting for the teacher, as the dashboard lists it. */
export type DashboardRecitation = {
  id: string;
  source: NoteSource;
  surah: number | null;
  ayah: number | null;
  reading?: Reading;
  /** ISO time. */
  createdAt: string;
  child?: TeacherChild;
};

/** The newest message of a child's parent. */
export type ParentReply = {
  child?: TeacherChild;
  /** How many of the parent's messages the teacher has not read. */
  unread: number;
  text: string;
  hasVoice: boolean;
  /** ISO time. */
  createdAt: string;
};

/** The teacher's home (GET /api/v1/teacher/dashboard, docs/contracts/teacher-dashboard.md). */
export type TeacherDashboard = {
  timeZone: string;
  /** "YYYY-MM-DD" */
  today: string;
  counts: {
    sessionsToday: number;
    sessionsThisWeek: number;
    recitations: number;
    newReplies: number;
    openMinutes: number;
    students: number;
  };
  /** Today's and the next 6 days' lessons that have not ended, soonest first. */
  sessions: DashboardSession[];
  /** The 3 oldest recitations waiting. */
  recitations: DashboardRecitation[];
  /** The 2 newest parent replies. */
  replies: ParentReply[];
};

type ApiDashboard = Omit<TeacherDashboard, "sessions" | "recitations" | "replies"> & {
  sessions: (Omit<DashboardSession, "child"> & { child: ApiChild | null })[];
  recitations: (Omit<DashboardRecitation, "child" | "reading"> & {
    child: ApiChild | null;
    reading?: Reading | null;
  })[];
  replies: {
    child: ApiChild | null;
    unread: number;
    message: { text: string; voice: unknown; createdAt: string };
  }[];
};

const withChild = (child: ApiChild | null | undefined) => (child ? { child: toChild(child) } : {});

/** Only the fields the dashboard uses. Pure, so it is easy to test. */
export function toDashboard(data: ApiDashboard): TeacherDashboard {
  const { counts } = data;
  return {
    timeZone: data.timeZone,
    today: data.today,
    counts: {
      sessionsToday: counts.sessionsToday,
      sessionsThisWeek: counts.sessionsThisWeek,
      recitations: counts.recitations,
      newReplies: counts.newReplies,
      openMinutes: counts.openMinutes,
      students: counts.students,
    },
    sessions: data.sessions.map(({ kind, id, date, start, end, topic, child }) => ({
      kind,
      id,
      date,
      start,
      end,
      topic,
      ...withChild(child),
    })),
    recitations: data.recitations.map(({ id, source, surah, ayah, reading, createdAt, child }) => ({
      id,
      source,
      surah,
      ayah,
      createdAt,
      ...(reading ? { reading } : {}),
      ...withChild(child),
    })),
    replies: data.replies.map(({ child, unread, message }) => ({
      unread,
      text: message.text,
      hasVoice: Boolean(message.voice),
      createdAt: message.createdAt,
      ...withChild(child),
    })),
  };
}

/** The teacher's home in one request (GET /api/v1/teacher/dashboard). */
export async function getDashboard(token: string): Promise<ApiResult<TeacherDashboard>> {
  const result = await apiRequest<ApiDashboard>(`${BASE}/dashboard`, { token });
  return result.ok ? { ok: true, data: toDashboard(result.data) } : result;
}

/** How many parent messages the teacher has not read (GET /api/v1/teacher/messages). */
export async function unreadReplies(token: string): Promise<ApiResult<number>> {
  const result = await apiRequest<{ unread: number }>(`${BASE}/messages`, { token });
  return result.ok ? { ok: true, data: result.data.unread } : result;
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

/** Why a teacher may open a child's progress. The API accepts these only. */
export const ACCESS_REASONS = [
  "lesson_preparation",
  "progress_review",
  "parent_question",
  "support_request",
  "child_safety",
] as const;

/** Says why this teacher opens the child's progress. The reason is sent in the body only. */
export function openStudentProgress(token: string, childId: string, reason: string) {
  return apiRequest<unknown>(`${BASE}/children/${encodeURIComponent(childId)}/access`, {
    method: "POST",
    token,
    body: { reason },
  });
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

/**
 * The teacher's settings (GET and PATCH /api/v1/teacher/settings, Mousa's contract): the dashboard's
 * language, and the time zone they read their hours and lessons in (teacher-zone.ts saves it). The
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

/** Saves where the teacher is. The API keeps their hours and lessons at the same moments. */
export async function saveTimeZone(
  token: string,
  timeZone: string,
): Promise<ApiResult<TeacherSettings>> {
  const result = await apiRequest<SettingsResponse>(`${BASE}/settings`, {
    method: "PATCH",
    token,
    body: { timeZone },
  });
  return result.ok ? { ok: true, data: toSettings(result.data.settings) } : result;
}

/** What is wrong with an ayah's Quran content (Flag content on the recitation review). */
export type QuranReportReason = "verse_text" | "reference_audio" | "inappropriate" | "other";

/** What sending a report came to: 409 means this teacher already has one open on the ayah. */
export type ReportResult = "sent" | "already-reported" | "failed";

/** Reads the API's answer to a report. Pure, so it is easy to test. */
export function toReportResult(result: ApiResult<unknown>): ReportResult {
  if (result.ok) return "sent";
  return result.error.status === 409 ? "already-reported" : "failed";
}

/** Reports an ayah's Quran content (POST /api/v1/teacher/quran-reports). */
export async function reportQuranAyah(
  token: string,
  report: { surah: number; ayah: number; reason: QuranReportReason; details?: string },
): Promise<ReportResult> {
  const details = report.details?.trim();
  const result = await apiRequest<unknown>(`${BASE}/quran-reports`, {
    method: "POST",
    token,
    body: {
      surah: report.surah,
      ayah: report.ayah,
      reason: report.reason,
      ...(details ? { details } : {}),
    },
  });
  return toReportResult(result);
}

/** A surah's name in both languages, as the API sends it. */
type SurahNameBoth = { en: string; ar: string };

/** One child of "My students" (GET /teacher/children, docs/contracts/teacher-students.md). */
export type MyStudent = TeacherChild & {
  level: LevelName | null;
  quranLevel: number | null;
  arabicLevel: number | null;
  /** Where the child is in the Quran, or null before they start. */
  current: { surah: number; name: SurahNameBoth; ayah: number } | null;
  /** The newest decided recitation, by any of the child's teachers, or null. */
  lastReview: {
    decision: "correct" | "needs_practice" | "poor_audio";
    reviewedAt: string;
  } | null;
  /** How many messages this teacher wrote to the parent ("Session notes · 2 from you"). */
  messagesSent: number;
  /** The platform asks why before it shows this child's progress, which is empty until then. */
  reasonRequired?: boolean;
};

type ApiStudent = ApiChild & Partial<Omit<MyStudent, keyof TeacherChild>>;

/** Reads one child of GET /teacher/children. Pure, so it is easy to test. */
export function toStudent(child: ApiStudent): MyStudent {
  return {
    ...toChild(child),
    level: child.level ?? null,
    quranLevel: child.quranLevel ?? null,
    arabicLevel: child.arabicLevel ?? null,
    current: child.current ?? null,
    ...(child.reasonRequired ? { reasonRequired: true } : {}),
    lastReview: child.lastReview
      ? { decision: child.lastReview.decision, reviewedAt: child.lastReview.reviewedAt }
      : null,
    messagesSent: child.messagesSent ?? 0,
  };
}

/** The children assigned to this teacher now (GET /api/v1/teacher/children). */
export async function listMyStudents(token: string): Promise<ApiResult<MyStudent[]>> {
  const result = await apiRequest<{ children: ApiStudent[] }>(`${BASE}/children`, { token });
  return result.ok ? { ok: true, data: result.data.children.map(toStudent) } : result;
}

export function assignStudentLevel(token: string, id: string, level: LevelName) {
  return apiRequest<{ level: LevelName }>(`${BASE}/children/${id}/level`, {
    method: "PATCH",
    token,
    body: { level },
  });
}

/** A surah of the app, and whether the child's Quran teacher says they know it by heart. */
export type StudentSurah = {
  surah: number;
  name: { en: string; ar: string };
  ayat: number;
  /** How many of its ayahs the child recited right. */
  ayatRight: number;
  memorized: boolean;
};

const surahsPath = (childId: string) =>
  `${BASE}/children/${encodeURIComponent(childId)}/memorized-surahs`;

/** "not-quran": the teacher gives only Arabic, so this is not theirs to say. */
export async function listStudentSurahs(
  token: string,
  childId: string,
): Promise<StudentSurah[] | "not-quran" | "failed"> {
  const result = await apiRequest<{ surahs: StudentSurah[] }>(surahsPath(childId), { token });
  if (result.ok) return result.data.surahs;
  return result.error.code === "not_quran_teacher" ? "not-quran" : "failed";
}

/** Says the child knows this surah by heart, or takes it back. */
export async function markSurahMemorized(
  token: string,
  childId: string,
  surah: number,
  memorized: boolean,
): Promise<boolean> {
  const result = await apiRequest<unknown>(`${surahsPath(childId)}/${surah}`, {
    method: "PUT",
    token,
    body: { memorized },
  });
  return result.ok;
}
