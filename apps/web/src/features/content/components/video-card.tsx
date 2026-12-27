import { Button } from "@tibyan/ui";
import {
  type DragEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  type SavedVideo,
  VIDEO_ACCEPT,
  videoKindLabel,
  videoLength,
} from "@/features/content/utils/add-planet";
import {
  CircleCheckIcon,
  DownloadIcon,
  LoaderCircleIcon,
  PlayIcon,
} from "@/shared/components/dashboard-icons";
import { VideoIcon } from "@/shared/components/session-icons";
import { formatDate, formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { FieldNote } from "./form-parts";
import { CARD, CardHeading } from "./planet-form-look";

// Video · optional (tibyan v2, "content admin" · Planet content): a drop zone until a video is
// sent, then the video with its name, when it was sent, its length, size and kind, "Ready to
// publish", and "Replace video". AVI and MKV are made ready on the server first.

export type VideoState =
  | { stage: "empty" }
  | { stage: "uploading"; fileName: string; preview: string | null }
  | { stage: "saved"; video: SavedVideo; preview: string | null };

export type VideoError = "tooBig" | "wrongKind" | "noConvert" | "uploadFailed" | "needsTitle";

/** An AVI or MKV is made ready on the server; the browser may not play it before. */
export const CONVERTED = /\.(avi|mkv)$/i;
/** How often a video being made ready is asked about. */
export const VIDEO_POLL_MS = 5000;

/** Why an upload failed, from the server's answer. */
export function uploadError(status: number | undefined, fileName: string): VideoError {
  if (status === 413) return "tooBig";
  if (status === 415) return CONVERTED.test(fileName) ? "noConvert" : "wrongKind";
  return "uploadFailed";
}

const MB = 1024 * 1024;

/** The video: choose, watch or remove it. */
export function VideoCard({
  state,
  error,
  onPick,
  onLength,
  title,
  dropText,
  inside = false,
  onWatch,
  playerRef,
  onTime,
  children,
}: {
  state: VideoState;
  error: VideoError | null;
  onPick: (file: File) => void;
  /** The preview's reading of the video's length, in whole seconds, or null when it cannot. */
  onLength?: (seconds: number | null) => void;
  /** Another title, such as the story's "Story video · optional" (which has no line under it). */
  title?: string;
  /** Another drop line, such as "Drag and drop the story video here". */
  dropText?: string;
  /** Inside another card (the story's step 1), not a card of its own. */
  inside?: boolean;
  /** Gets a video saved before, to watch it; false when it could not be read. */
  onWatch?: () => Promise<boolean>;
  playerRef?: RefObject<HTMLVideoElement | null>;
  /** The second the player is at, once it was played or moved. */
  onTime?: (seconds: number) => void;
  /** Under the video, such as its questions. */
  children?: ReactNode;
}) {
  const { dict } = useI18n();
  const v = dict.contentAdmin.add.planetLesson.video;
  const id = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const busy = state.stage === "uploading";

  const choose = () => picker.current?.click();
  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !busy) onPick(file);
  }

  return (
    <section className={inside ? "flex flex-col gap-4" : CARD} aria-labelledby="planet-video">
      <CardHeading
        id="planet-video"
        title={title ?? v.title}
        sub={title ? undefined : v.sub}
        small={inside}
      />
      <input
        ref={picker}
        type="file"
        accept={VIDEO_ACCEPT}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onPick(file);
        }}
      />

      {state.stage === "empty" ? (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          className={`flex flex-col items-center gap-2 rounded-card border-2 border-dashed px-4 py-8 text-center ${
            dragging ? "border-primary bg-secondary" : "border-primary/30 bg-secondary/50"
          }`}
        >
          <DownloadIcon className="size-6 text-primary" />
          <p className="text-[13px] leading-5 font-bold text-ink">{dropText ?? v.drop}</p>
          <p className="text-[13px] leading-5 font-medium text-ink-muted">{v.formats}</p>
          <Button variant="secondary" onClick={choose} className="mt-2">
            {v.upload}
          </Button>
        </div>
      ) : (
        <div
          onDragOver={(event) => event.preventDefault()}
          onDrop={drop}
          className="grid items-center gap-6 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]"
        >
          <VideoPreview
            state={state}
            onLength={onLength}
            onWatch={onWatch}
            playerRef={playerRef}
            onTime={onTime}
          />
          <Details state={state} onReplace={choose} />
        </div>
      )}
      {error && <FieldNote id={id} error={v[error]} />}
      {children}
    </section>
  );
}

/** The video's name, when it was sent, its length, size and kind, its state, and Replace. */
function Details({
  state,
  onReplace,
}: {
  state: Exclude<VideoState, { stage: "empty" }>;
  onReplace: () => void;
}) {
  const { dict, locale } = useI18n();
  const v = dict.contentAdmin.add.planetLesson.video;
  const busy = state.stage === "uploading";
  const video = state.stage === "saved" ? state.video : null;
  const meta = video
    ? [
        formatDate(locale, new Date(video.uploadedAt), { hour: "2-digit", minute: "2-digit" }),
        videoLength(video.durationSeconds),
        video.size === null
          ? null
          : v.sizeMb.replace(
              "{size}",
              formatNumber(locale, Math.max(1, Math.round(video.size / MB))),
            ),
        video.status === "ready" ? videoKindLabel(video.mimeType, video.fileName) : null,
      ].filter((part): part is string => part !== null)
    : [];
  const fileName = video?.fileName ?? (state.stage === "uploading" ? state.fileName : "");

  return (
    <div className="flex min-w-0 flex-col items-start gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <bdi className="truncate text-xl leading-7 font-bold text-ink">{fileName}</bdi>
        {meta.length > 0 && (
          <p className="text-[13px] leading-5 font-medium text-ink-muted">
            {v.uploaded
              .replace("{time}", meta[0] ?? "")
              .replace(/ · \{length\}| · \{size\}| · \{kind\}/g, "")}
            {meta.slice(1).map((part) => ` · ${part}`)}
          </p>
        )}
      </div>
      <p role="status" className="flex">
        {state.stage === "uploading" || video?.status === "processing" ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-[13px] leading-5 font-bold text-on-secondary">
            <LoaderCircleIcon className="size-4 motion-safe:animate-spin" />
            {state.stage === "uploading" ? v.uploading : v.processing}
          </span>
        ) : video?.status === "ready" ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-tint px-2.5 py-1 text-[13px] leading-5 font-bold text-success">
            <CircleCheckIcon className="size-4" />
            {v.ready}
          </span>
        ) : (
          <span className="text-[13px] leading-5 font-medium text-danger">{v.failed}</span>
        )}
      </p>
      <Button variant="secondary" disabled={busy} onClick={onReplace}>
        {v.replace}
      </Button>
    </div>
  );
}

/** The video itself, with Ola's round play button and its length; a picture until it is played. */
export function VideoPreview({
  state,
  onLength,
  onWatch,
  playerRef,
  onTime,
}: {
  state: Exclude<VideoState, { stage: "empty" }>;
  onLength?: (seconds: number | null) => void;
  onWatch?: () => Promise<boolean>;
  playerRef?: RefObject<HTMLVideoElement | null>;
  onTime?: (seconds: number) => void;
}) {
  const { dict } = useI18n();
  const v = dict.contentAdmin.add.planetLesson.video;
  const own = useRef<HTMLVideoElement>(null);
  const player = playerRef ?? own;
  const [playing, setPlaying] = useState(false);
  const [opening, setOpening] = useState<"idle" | "loading" | "failed">("idle");
  // Another video starts from its picture; one the author asked to watch plays once it is here
  const source = state.preview;
  const asked = useRef(false);
  useEffect(() => {
    setPlaying(asked.current);
    if (asked.current) player.current?.play().catch(() => undefined);
    asked.current = false;
  }, [source, player]);

  async function watch() {
    setOpening("loading");
    asked.current = true;
    const ready = (await onWatch?.()) ?? false;
    if (!ready) asked.current = false;
    setOpening(ready ? "idle" : "failed");
  }
  const canWatch = onWatch && state.stage === "saved" && state.video.status === "ready";
  const length = state.stage === "saved" ? videoLength(state.video.durationSeconds) : null;
  return (
    <div className="relative aspect-video overflow-hidden rounded-card bg-secondary">
      {state.preview ? (
        <>
          {/* The author's own video, to check it: it has no captions to show */}
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video
            ref={player}
            src={state.preview}
            preload="metadata"
            onLoadedMetadata={(event) => {
              const { duration } = event.currentTarget;
              onLength?.(Number.isFinite(duration) ? Math.round(duration) : null);
            }}
            onError={() => onLength?.(null)}
            onTimeUpdate={(event) => onTime?.(event.currentTarget.currentTime)}
            onSeeked={(event) => onTime?.(event.currentTarget.currentTime)}
            controls={playing}
            className="size-full object-contain"
          />
          {!playing && (
            <button
              type="button"
              aria-label={v.play}
              onClick={() => {
                setPlaying(true);
                void player.current?.play();
              }}
              className="absolute inset-0 m-auto grid size-14 place-items-center rounded-full bg-surface text-primary shadow-md focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <PlayIcon className="size-6 translate-x-0.5" />
            </button>
          )}
        </>
      ) : canWatch ? (
        <>
          <button
            type="button"
            aria-label={v.play}
            aria-busy={opening === "loading"}
            disabled={opening === "loading"}
            onClick={() => void watch()}
            className="absolute inset-0 m-auto grid size-14 place-items-center rounded-full bg-surface text-primary shadow-md focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {opening === "loading" ? (
              <LoaderCircleIcon className="size-6 motion-safe:animate-spin" />
            ) : (
              <PlayIcon className="size-6 translate-x-0.5" />
            )}
          </button>
          {opening === "failed" && (
            <p
              role="alert"
              className="absolute inset-x-3 top-3 text-center text-[13px] leading-5 font-medium text-danger"
            >
              {v.watchFailed}
            </p>
          )}
        </>
      ) : (
        <VideoIcon className="absolute inset-0 m-auto size-10 text-primary" />
      )}
      {length && !playing && (
        <span className="absolute end-3 bottom-3 rounded-full bg-surface px-2 py-0.5 text-[13px] leading-5 font-bold text-ink">
          {length}
        </span>
      )}
    </div>
  );
}
