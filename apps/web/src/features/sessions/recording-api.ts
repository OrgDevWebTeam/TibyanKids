import { type ApiResult, apiRequest, apiUrl } from "@/lib/api/client";

// The video of a session (Session details · Session recording): the teacher uploads it once the
// session is over, and only the child's parent watches it, in Past sessions; of a group session, the
// parents of the children who were in it. The file is
// kept encrypted and deleted after some weeks; the player gets a link that works for a few hours.

/** The video the teacher uploaded of a lesson. */
export type SessionRecording = {
  bytes: number;
  contentType: string;
  uploadedAt: string;
  /** When the platform deletes it. */
  expiresAt: string;
  /** False while it is the teacher's draft: they can replace it, and no parent sees it. */
  submitted: boolean;
};

/** The kinds of video the API takes: what a phone or a computer records, and Google Meet saves. */
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

/** Same as the API's SESSION_VIDEO_MAX_MB default. A larger file gets 413 anyway. */
export const VIDEO_MAX_BYTES = 1024 * 1024 * 1024;

/** The session a video is of: one lesson of a weekly booking, or a group session. */
export type RecordedSession = { bookingId: string; date: string } | { groupSessionId: string };

const sessionPath = (session: RecordedSession) =>
  "groupSessionId" in session
    ? `group-sessions/${encodeURIComponent(session.groupSessionId)}`
    : `bookings/${encodeURIComponent(session.bookingId)}/lessons/${encodeURIComponent(session.date)}`;

const recordingPath = (session: RecordedSession) =>
  `/api/v1/teacher/${sessionPath(session)}/recording`;

/** Why an upload did not go through. */
export type UploadError = "too-large" | "not-video" | "not-set-up" | "gone" | "failed";

export function uploadError(status: number): UploadError {
  if (status === 413) return "too-large";
  if (status === 400) return "not-video";
  if (status === 503) return "not-set-up";
  if (status === 404 || status === 409) return "gone";
  return "failed";
}

/**
 * Uploads the video of a session that is over (PUT .../recording), telling `onProgress` how much has
 * gone (0 to 1). XMLHttpRequest, as fetch cannot tell how far an upload is. A new video replaces
 * the old one. `signal` stops it.
 */
export function uploadRecording(
  token: string,
  lesson: RecordedSession,
  file: File,
  onProgress: (part: number) => void,
  signal?: AbortSignal,
): Promise<{ ok: true; data: SessionRecording } | { ok: false; error: UploadError }> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open("PUT", apiUrl(recordingPath(lesson)));
    request.setRequestHeader("Authorization", `Bearer ${token}`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status !== 200) {
        resolve({ ok: false, error: uploadError(request.status) });
        return;
      }
      try {
        const body = JSON.parse(request.responseText) as { recording: SessionRecording };
        resolve({ ok: true, data: body.recording });
      } catch {
        resolve({ ok: false, error: "failed" });
      }
    };
    request.onerror = () => resolve({ ok: false, error: "failed" });
    request.onabort = () => resolve({ ok: false, error: "failed" });
    signal?.addEventListener("abort", () => request.abort());
    const form = new FormData();
    form.append("video", file);
    request.send(form);
  });
}

/** Removes the video of a session (DELETE .../recording). */
export function deleteRecording(token: string, lesson: RecordedSession): Promise<ApiResult<void>> {
  return apiRequest<void>(recordingPath(lesson), { method: "DELETE", token });
}

/**
 * The address the parent's player loads the video from (POST .../recording-link, then
 * /api/v1/session-videos?token=). The API writes the viewing down.
 */
export async function recordingWatchUrl(
  token: string,
  childId: string,
  lesson: RecordedSession,
): Promise<ApiResult<string>> {
  return watchUrlFrom(
    token,
    `/api/v1/children/${encodeURIComponent(childId)}/${sessionPath(lesson)}/recording-link`,
  );
}

/** The same for a platform admin, by the id of the session in their list. */
export const adminWatchUrl = (token: string, sessionId: string) =>
  watchUrlFrom(token, `/api/v1/admin/sessions/${encodeURIComponent(sessionId)}/links/recording`);

async function watchUrlFrom(token: string, path: string): Promise<ApiResult<string>> {
  const result = await apiRequest<{ token: string }>(path, { method: "POST", token });
  if (!result.ok) return result;
  return {
    ok: true,
    data: apiUrl(`/api/v1/session-videos?${new URLSearchParams({ token: result.data.token })}`),
  };
}

/** "1.2 GB", "350 MB": the size of a video, in the locale's digits. */
export function videoSize(locale: string, bytes: number): string {
  const gb = bytes / 1024 ** 3;
  const unit = gb >= 1 ? "gigabyte" : "megabyte";
  const value = gb >= 1 ? gb : Math.max(1, bytes / 1024 ** 2);
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "short",
    maximumFractionDigits: gb >= 1 ? 1 : 0,
  }).format(value);
}
