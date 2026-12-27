import { type ApiResult, apiRequest } from "@/shared/api/client";

/** A word or a sentence the child read aloud. */
type Reading = { id: string; stage: "words" | "sentences"; text: string | null };

/** A reading that waits for a teacher. */
export type WaitingReading = Reading & { recordedAt: string };

/** What a teacher said about a reading. */
export type ReadingReview = Reading & {
  decision: "correct" | "needs_practice" | "poor_audio";
  /** The recording it is about, for the teacher's voice. */
  attemptId?: string;
  comment: string | null;
  /** What the teacher said; null when they left no voice. */
  voice?: { available: boolean } | null;
  /** Null when the account has no name, or no longer exists. */
  teacherName: string | null;
  reviewedAt: string;
};

export type ArabicReviews = { waiting: WaitingReading[]; reviews: ReadingReview[] };

/** The child's Arabic readings a teacher checks (GET /api/v1/children/:id/arabic-reviews). */
export function getArabicReviews(
  token: string,
  childId: string,
): Promise<ApiResult<ArabicReviews>> {
  return apiRequest<ArabicReviews>(
    `/api/v1/children/${encodeURIComponent(childId)}/arabic-reviews`,
    { token },
  );
}
