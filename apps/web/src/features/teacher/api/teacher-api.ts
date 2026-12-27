import { type ApiResult, apiRequest } from "@/shared/api/client";

// The teacher's side of the API (BE-08, BE-09, BE-10): their weekly hours, the weekly lessons
// parents booked with them, and the Quran recitations the checker was not sure about. A teacher
// only ever sees the children assigned to them, and only a few fields of each. Times are "HH:MM"
// in the family time zone the API sends with them. Only the fields the screens use.

export const BASE = "/api/v1/teacher";

/** 0 = Sunday ... 6 = Saturday, as the API counts. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** What a teacher sees of a child: never the date of birth, photo or family. */
export type TeacherChild = { id: string; name: string; nickname?: string };

export type ApiChild = {
  id: string;
  name: string;
  nickname: string | null;
  quranLevel?: number | null;
  arabicLevel?: number | null;
};

/** A child as the teacher's pages use it. */
export function toChild({ id, name, nickname }: ApiChild): TeacherChild {
  return nickname ? { id, name, nickname } : { id, name };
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
