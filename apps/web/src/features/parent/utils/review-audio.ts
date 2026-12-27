import { type ApiResult, apiDownload, apiRequest, apiUrl, errorKind } from "@/shared/api/client";

// What a parent can listen to about one recording: the child's recitation, and what the teacher said
// about it (docs/contracts/quran-progress.md). Both are kept for 14 days.

/** What the API says about a teacher's voice: not `available` once it was deleted on its date. */
export type ReviewVoice = { available: boolean };

/** The address of one recitation. */
const attemptPath = (childId: string, attemptId: string) =>
  `/api/v1/children/${encodeURIComponent(childId)}/recitation-attempts/${encodeURIComponent(attemptId)}`;

/** The child's recording: a link good for a few minutes, then the sound itself. */
export async function getRecording(
  token: string,
  childId: string,
  attemptId: string,
): Promise<ApiResult<Blob>> {
  const link = await apiRequest<{ token: string }>(
    `${attemptPath(childId, attemptId)}/recording-link`,
    { method: "POST", token },
  );
  if (!link.ok) return link;
  try {
    const query = new URLSearchParams({ token: link.data.token });
    const response = await fetch(apiUrl(`/api/v1/recordings?${query}`));
    return response.ok
      ? { ok: true, data: await response.blob() }
      : { ok: false, error: { kind: errorKind(response.status), status: response.status } };
  } catch {
    return { ok: false, error: { kind: "network" } };
  }
}

/** The teacher's voice about that recording. It needs the login, so it is fetched as a blob. */
export async function getReviewVoice(
  token: string,
  childId: string,
  attemptId: string,
): Promise<ApiResult<Blob>> {
  const result = await apiDownload(`${attemptPath(childId, attemptId)}/review-voice`, token);
  return result.ok ? { ok: true, data: result.data.blob } : result;
}
