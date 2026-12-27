import { type ApiResult, apiRequest } from "@/shared/api/client";

// The reciter's recitation of each surah (docs/contracts/reference-recitations.md): GET
// /api/v1/content/reference-surahs and one surah, and the upload of one ayah's mp3. The AI service
// checks a file before it is kept; a surah joins the app's ayat once every ayah has one.

export type ReferenceSurahRow = {
  surah: number;
  nameAr: string;
  nameEn: string;
  ayat: number;
  uploaded: number;
  bundled: boolean;
  inApp: boolean;
};

export type ReferenceWord = {
  position: number;
  text: string;
  startMs: number | null;
  endMs: number | null;
};

export type ReferenceAyah = {
  ayah: number;
  text: string;
  words: ReferenceWord[];
  hasFile: boolean;
  durationMs: number | null;
  uploadedAt: string | null;
  audioUrl: string | null;
};

export type ReferenceSurah = Omit<ReferenceSurahRow, "ayat" | "uploaded"> & {
  ayat: ReferenceAyah[];
};

/** Why the AI service did not keep a file. */
export type UploadProblem =
  "TOO_LONG" | "WORDS_DIFFER" | "NOT_UNDERSTOOD" | "ALIGN_FAILED" | "UNREADABLE";

const PROBLEMS: readonly UploadProblem[] = [
  "TOO_LONG",
  "WORDS_DIFFER",
  "NOT_UNDERSTOOD",
  "ALIGN_FAILED",
  "UNREADABLE",
];

const SURAHS = "/api/v1/content/reference-surahs";

/** Reads which surahs have a reference recitation. */
export function listReferenceSurahs(
  token: string,
): Promise<ApiResult<{ surahs: ReferenceSurahRow[] }>> {
  return apiRequest(SURAHS, { token });
}

/** Reads one surah's recitations. */
export function getReferenceSurah(
  token: string,
  surah: number,
): Promise<ApiResult<{ surah: ReferenceSurah }>> {
  return apiRequest(`${SURAHS}/${surah}`, { token });
}

/** Sends the recitation of one ayah. */
export function uploadReferenceAyah(
  token: string,
  surah: number,
  ayah: number,
  file: File,
): Promise<ApiResult<{ ayah: ReferenceAyah; surahInApp: boolean }>> {
  const body = new FormData();
  body.set("audio", file);
  return apiRequest(`${SURAHS}/${surah}/ayat/${ayah}`, { method: "PUT", token, body });
}

/** What went wrong with an upload, as the page says it: the AI's reason, or the request's. */
export type UploadFailure =
  | { problem: UploadProblem; wordsDiffer: number[] }
  | { problem: "notMp3" | "tooLarge" | "unavailable" | "failed" };

/** The failure of an upload's answer. */
export function uploadFailure(result: ApiResult<unknown>): UploadFailure | null {
  if (result.ok) return null;
  const { status, body } = result.error;
  const problem = body?.problem;
  if (typeof problem === "string" && (PROBLEMS as readonly string[]).includes(problem)) {
    const differ = Array.isArray(body?.wordsDiffer) ? body.wordsDiffer : [];
    return {
      problem: problem as UploadProblem,
      wordsDiffer: differ.filter((n): n is number => typeof n === "number"),
    };
  }
  if (status === 415) return { problem: "notMp3" };
  if (status === 413) return { problem: "tooLarge" };
  if (status === 503) return { problem: "unavailable" };
  return { problem: "failed" };
}

/** True for a file the page can send: an mp3. */
export const isMp3 = (file: File) =>
  file.type === "audio/mpeg" || file.type === "audio/mp3" || /\.mp3$/i.test(file.name);
