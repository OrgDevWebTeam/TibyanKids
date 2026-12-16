import { type ApiResult, apiRequest } from "@/lib/api/client";

// The parent's Quran progress tab (SCR-P05, Figma "Parent Dashboard", section 5):
// GET /api/v1/children/:id/quran-progress (docs/contracts/quran-progress.md v1.1, #173 and #184).
// Where the child is in the surahs of the prototype, the recitations waiting for the teacher, the
// surahs the child knows by heart, and the teacher's latest decision with their comment.
//
// The design draws more than the API sends yet (asked of Maya, docs: design-api-audit, section 6):
// what the AI was unsure about ("the madd"), the attempts the AI asked to practise more with the
// tries left, a recording to play, and the teacher's voice comment. Each is read here when the API
// sends it, under the names asked for, and left out until then.

/** A surah's name as the API sends it (names only, no Quranic text). */
export type SurahName = { en: string; ar: string };

/** Text in both languages, as the API sends it. */
type Both = { en: string; ar: string };

/** A recitation the AI could not confirm, waiting for the teacher. */
export type Waiting = {
  attemptId: string;
  ayah: number;
  recordedAt: string;
  /** `ai_unsure`: the AI listened and was not sure; `not_checked`: the AI was not working. */
  reason: "ai_unsure" | "not_checked";
  /** What the AI was unsure about ("the madd"), once the API sends it. */
  about: Both | null;
  /** Whether the recording can be played (the API keeps none yet: contract decision 7). */
  hasRecording: boolean;
};

/** An attempt the AI asked the child to practise more, once the API sends them. */
export type Practice = {
  attemptId: string;
  ayah: number;
  recordedAt: string;
  /** The tries left to practise. */
  triesLeft: number;
  hasRecording: boolean;
};

/** The teacher's latest decision about a recitation. */
export type Review = {
  ayah: number;
  reviewedAt: string;
  /** What the teacher wrote for the parent, or null. */
  comment: string | null;
  /** Who decided; null when their account no longer exists. */
  teacher: { id: string; name: string | null } | null;
  /** Whether the teacher left a voice comment (asked of Mohammad and Maya; none yet). */
  hasVoice: boolean;
};

export type QuranProgress = {
  /** The surah and ayah the child is on, and how much of that surah is memorized; null before the first try. */
  current: { surah: number; name: SurahName; ayah: number; percent: number } | null;
  /** Recordings the checker was not sure about that no teacher has decided yet. */
  waitingForTeacher: number;
  /** The newest of those, at most 20. */
  waiting: Waiting[];
  practice: Practice[];
  /** The surahs memorized, in the order the child learns them. */
  memorized: { surah: number; name: SurahName }[];
  /** The teacher's latest decision, or null before any. */
  review: Review | null;
};

type ApiSurah = {
  surah: number;
  name: SurahName | null;
  status: "not_started" | "in_progress" | "memorized";
  ayat?: number;
  ayatMemorized?: number;
};

type ApiWaiting = {
  attemptId: string;
  ayah: number;
  recordedAt: string;
  reason: string;
  about?: Both | null;
  hasRecording?: boolean;
};

type ApiPractice = {
  attemptId: string;
  ayah: number;
  recordedAt: string;
  triesLeft: number;
  hasRecording?: boolean;
};

type ApiReview = {
  ayah: number;
  reviewedAt: string;
  comment?: string | null;
  teacher?: { id: string; name: string | null } | null;
  voice?: { available?: boolean } | null;
};

type ApiProgress = {
  current: { surah: number; name: SurahName | null; ayah: number; percent: number } | null;
  waitingForTeacher: number;
  waiting?: ApiWaiting[];
  practice?: ApiPractice[];
  surahs: ApiSurah[];
  reviews?: ApiReview[];
};

export async function getQuranProgress(
  token: string,
  childId: string,
): Promise<ApiResult<QuranProgress>> {
  const result = await apiRequest<{ progress: ApiProgress }>(
    `/api/v1/children/${encodeURIComponent(childId)}/quran-progress`,
    { token },
  );
  if (!result.ok) return result;
  return { ok: true, data: toQuranProgress(result.data.progress) };
}

/** The ayat memorized and all the ayat of the surahs the child learns, for the Quran planet's ring. */
export async function getQuranAyat(
  token: string,
  childId: string,
): Promise<ApiResult<{ done: number; items: number }>> {
  const result = await apiRequest<{ progress: Pick<ApiProgress, "surahs"> }>(
    `/api/v1/children/${encodeURIComponent(childId)}/quran-progress`,
    { token },
  );
  if (!result.ok) return result;
  const { surahs } = result.data.progress;
  return {
    ok: true,
    data: {
      done: surahs.reduce((sum, surah) => sum + countOf(surah.ayatMemorized ?? 0), 0),
      items: surahs.reduce((sum, surah) => sum + countOf(surah.ayat ?? 0), 0),
    },
  };
}

export function toQuranProgress(progress: ApiProgress): QuranProgress {
  const { current } = progress;
  const latest = progress.reviews?.[0];
  return {
    current:
      current && current.name
        ? {
            surah: current.surah,
            name: current.name,
            ayah: current.ayah,
            percent: percentOf(current.percent),
          }
        : null,
    waitingForTeacher: countOf(progress.waitingForTeacher),
    waiting: (progress.waiting ?? []).map((item) => ({
      attemptId: item.attemptId,
      ayah: item.ayah,
      recordedAt: item.recordedAt,
      reason: item.reason === "not_checked" ? "not_checked" : "ai_unsure",
      about: both(item.about),
      hasRecording: item.hasRecording === true,
    })),
    practice: (progress.practice ?? []).map((item) => ({
      attemptId: item.attemptId,
      ayah: item.ayah,
      recordedAt: item.recordedAt,
      triesLeft: countOf(item.triesLeft),
      hasRecording: item.hasRecording === true,
    })),
    memorized: progress.surahs.flatMap(({ surah, name, status }) =>
      status === "memorized" && name ? [{ surah, name }] : [],
    ),
    review: latest
      ? {
          ayah: latest.ayah,
          reviewedAt: latest.reviewedAt,
          comment: latest.comment?.trim() || null,
          teacher: latest.teacher ?? null,
          hasVoice: latest.voice?.available === true,
        }
      : null,
  };
}

/** Both languages, or null when either is missing. */
function both(value: Both | null | undefined): Both | null {
  return value?.en && value.ar ? { en: value.en, ar: value.ar } : null;
}

/** 0 to 100, whole; the API rounds down so 100 means the surah is complete. */
function percentOf(value: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.floor(value))) : 0;
}

function countOf(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}
