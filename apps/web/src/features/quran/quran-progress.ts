import { type ApiResult, apiRequest } from "@/lib/api/client";

// The parent's Quran progress tab (SCR-P05, Figma "Parent Dashboard", section 5):
// GET /api/v1/children/:id/quran-progress (docs/contracts/quran-progress.md, #173). Where the
// child is in the surahs of the prototype, how many recordings the teacher still has to hear, and
// the surahs the child knows by heart. Only what the tab shows: the API's per-surah tries and the
// teacher's last decisions have no place in the design yet.

/** A surah's name as the API sends it (names only, no Quranic text). */
export type SurahName = { en: string; ar: string };

export type QuranProgress = {
  /** The surah and ayah the child is on, and how much of that surah is memorized; null before the first try. */
  current: { surah: number; name: SurahName; ayah: number; percent: number } | null;
  /** Recordings the checker was not sure about that no teacher has decided yet. */
  waitingForTeacher: number;
  /** The surahs memorized, in the order the child learns them. */
  memorized: { surah: number; name: SurahName }[];
};

type ApiSurah = {
  surah: number;
  name: SurahName | null;
  status: "not_started" | "in_progress" | "memorized";
};

type ApiProgress = {
  current: { surah: number; name: SurahName | null; ayah: number; percent: number } | null;
  waitingForTeacher: number;
  surahs: ApiSurah[];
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

export function toQuranProgress(progress: ApiProgress): QuranProgress {
  const { current } = progress;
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
    memorized: progress.surahs.flatMap(({ surah, name, status }) =>
      status === "memorized" && name ? [{ surah, name }] : [],
    ),
  };
}

/** 0 to 100, whole; the API rounds down so 100 means the surah is complete. */
function percentOf(value: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.floor(value))) : 0;
}

function countOf(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}
