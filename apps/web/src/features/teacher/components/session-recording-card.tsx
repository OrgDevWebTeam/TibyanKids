import { useRef, useState } from "react";
import { AlertBanner, Button } from "@tibyan/ui";
import { TrashIcon } from "@/shared/components/dashboard-icons";
import { VideoIcon } from "@/shared/components/session-icons";
import {
  type RecordedSession,
  type SessionRecording,
  type UploadError,
  VIDEO_MAX_BYTES,
  VIDEO_TYPES,
  deleteRecording,
  uploadRecording,
  videoSize,
} from "@/shared/api/recording-api";
import { fill, isolate, shortDay } from "@/shared/utils/session-format";
import { zonedNow } from "@/shared/utils/weekly-time";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

// Session details · Session recording (the teacher's design): the video of a session that is over,
// which only the child's parent can watch, or for a group session the parents of the children who
// were in it. None yet (Upload session recording), uploading (how far,
// Cancel), or uploaded (its size, when it is deleted). Replace and Remove are there until the teacher
// submits the session to the parent.

type Props = {
  lesson: RecordedSession;
  /** The child of a one-to-one session; left out for a group. */
  childName?: string;
  recording: SessionRecording | null;
  timeZone: string;
  card: string;
  onChange: (recording: SessionRecording | null) => void;
  /** The server takes no video for this session, so trying again cannot help. */
  onRefused?: () => void;
  /** A video is on its way, so the session cannot be submitted yet. */
  onUploading: (uploading: boolean) => void;
};

/** The recording of a lesson: send, watch or replace it. */
export function RecordingCard({
  lesson,
  childName,
  recording,
  timeZone,
  card,
  onChange,
  onRefused,
  onUploading,
}: Props) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.sessions.video;
  // Who can watch it: the one child's parent, or the parents of the group
  const name = childName === undefined ? undefined : isolate(childName);
  const input = useRef<HTMLInputElement>(null);
  const stop = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<UploadError | "remove-failed" | null>(null);
  const [removing, setRemoving] = useState(false);

  const upload = async (file: File) => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setError(null);
    if (!VIDEO_TYPES.includes(file.type)) return setError("not-video");
    if (file.size > VIDEO_MAX_BYTES) return setError("too-large");
    stop.current = new AbortController();
    setProgress(0);
    onUploading(true);
    const result = await uploadRecording(
      session.token,
      lesson,
      file,
      setProgress,
      stop.current.signal,
    );
    const cancelled = stop.current.signal.aborted;
    stop.current = null;
    setProgress(null);
    onUploading(false);
    if (result.ok) onChange(result.data);
    else if (!cancelled) {
      setError(result.error);
      if (result.error === "not-set-up" || result.error === "gone") onRefused?.();
    }
  };

  const remove = async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setRemoving(true);
    setError(null);
    const result = await deleteRecording(session.token, lesson);
    setRemoving(false);
    if (result.ok || result.error.kind === "not-found") onChange(null);
    else setError("remove-failed");
  };

  const day = (at: string) => shortDay(locale, zonedNow(new Date(at), timeZone).today);
  const uploading = progress !== null;
  const percent = Math.round((progress ?? 0) * 100);

  return (
    <section aria-labelledby="session-video" className={card}>
      <h2 id="session-video" className="leading-6 font-bold text-ink">
        {t.title}
      </h2>
      <input
        ref={input}
        type="file"
        accept={VIDEO_TYPES.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />

      {uploading && (
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="leading-6 font-bold text-ink">{t.uploading}</span>
            <span className="text-sm font-bold text-ink-muted" dir="ltr">
              {new Intl.NumberFormat(locale, { style: "percent" }).format(percent / 100)}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={t.uploading}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-2 overflow-hidden rounded-full bg-surface-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${percent}%` }}
            />
          </div>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.keepOpen}</p>
          <Button
            type="button"
            variant="ghost"
            className="self-start"
            onClick={() => stop.current?.abort()}
          >
            {t.cancelUpload}
          </Button>
        </div>
      )}

      {!uploading && recording && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3 rounded-card bg-surface-muted p-4">
            <span
              aria-hidden="true"
              className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary text-on-secondary"
            >
              <VideoIcon className="size-6" />
            </span>
            <div className="flex min-w-0 flex-col">
              <span className="leading-6 font-bold text-ink">
                {fill(t.uploaded, { date: day(recording.uploadedAt) })}
                {!recording.submitted && ` · ${dict.teacher.sessions.submit.draft}`}
              </span>
              <span className="text-sm leading-[22px] font-medium text-ink-muted">
                {fill(t.details, {
                  size: videoSize(locale, recording.bytes),
                  date: day(recording.expiresAt),
                })}
              </span>
            </div>
          </div>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {name === undefined ? t.onlyParents : fill(t.onlyParent, { name })}
          </p>
          {!recording.submitted && (
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="secondary" onClick={() => input.current?.click()}>
                {t.replace}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={removing}
                onClick={() => void remove()}
              >
                <TrashIcon className="size-5" />
                {t.remove}
              </Button>
            </div>
          )}
        </div>
      )}

      {!uploading && !recording && (
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <span
            aria-hidden="true"
            className="grid size-22 place-items-center rounded-full bg-secondary text-on-secondary"
          >
            <VideoIcon className="size-9" />
          </span>
          <p className="max-w-[420px] leading-7 font-medium text-ink-muted">
            {name === undefined ? t.groupBody : fill(t.body, { name })}
          </p>
          <Button type="button" variant="primary" onClick={() => input.current?.click()}>
            {t.upload}
          </Button>
          <p className="text-caption font-medium text-ink-muted">
            {fill(t.limits, { size: videoSize(locale, VIDEO_MAX_BYTES) })}
          </p>
        </div>
      )}

      {error && <AlertBanner tone="danger">{t.errors[error]}</AlertBanner>}
    </section>
  );
}
