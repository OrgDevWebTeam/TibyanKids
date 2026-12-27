import { useEffect, useRef, useState } from "react";
import {
  type SavedVideo,
  savedVideo,
  uploadVideo,
  videoOf,
  videoProblem,
} from "@/features/content/utils/add-planet";
import { getSession } from "@/shared/session/session-store";
import {
  CONVERTED,
  VIDEO_POLL_MS,
  type VideoError,
  type VideoState,
  uploadError,
} from "@/features/content/components/video-card";

// The video of a planet lesson or a story (Add content, New and Edit planet content): the author's
// own preview, the upload, and asking how an AVI or MKV is going until the server has made it ready.

/** How long to wait for the preview to say the video's length before sending it without. */
const LENGTH_WAIT_MS = 3000;

/**
 * idOf saves what the video belongs to when it is not saved yet and gives its id, or the error to
 * show instead. id is the saved lesson or story whose video is being made ready.
 */
export function useVideo(
  id: string | null,
  idOf: () => Promise<{ id: string } | { error: VideoError }>,
  first: SavedVideo | null = null,
  /** Whose saved video to watch, when it is not `id`: the published lesson being edited. */
  watchId: string | null = id,
) {
  const [video, setVideo] = useState<VideoState>(
    first ? { stage: "saved", video: first, preview: null } : { stage: "empty" },
  );
  const [videoError, setVideoError] = useState<VideoError | null>(null);
  // The preview tells the video's length once it has read it (VideoCard's onLength)
  const lengthRead = useRef<((seconds: number | null) => void) | null>(null);

  // The preview is the author's own file: let it go when it is replaced or the page closes
  const preview = video.stage === "empty" ? null : video.preview;
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  // An AVI or MKV is made ready on the server: ask how it is going until it is done
  const processing = video.stage === "saved" && video.video.status === "processing";
  useEffect(() => {
    if (!processing || !id) return;
    const timer = window.setInterval(() => {
      const session = getSession();
      if (session.status !== "signed-in") return;
      void videoOf(session.token, id).then((result) => {
        if (result.ok && result.data && result.data.status !== "processing") {
          const done = result.data;
          setVideo((now) => (now.stage === "saved" ? { ...now, video: done } : now));
        }
      });
    }, VIDEO_POLL_MS);
    return () => window.clearInterval(timer);
  }, [processing, id]);

  /** Gets a video saved before, so the author can watch it; false when it could not be read. */
  async function watch(): Promise<boolean> {
    const session = getSession();
    if (session.status !== "signed-in" || !watchId) return false;
    const found = await savedVideo(session.token, watchId);
    if (!found.ok) return false;
    const url = URL.createObjectURL(found.data);
    setVideo((now) => (now.stage === "saved" ? { ...now, preview: url } : now));
    return true;
  }

  /** Sends the file; true once the video is saved. */
  async function pick(file: File): Promise<boolean> {
    setVideoError(null);
    const problem = videoProblem(file);
    if (problem) {
      setVideoError(problem);
      return false;
    }
    const session = getSession();
    if (session.status !== "signed-in") return false;
    const owner = await idOf();
    if ("error" in owner) {
      setVideoError(owner.error);
      return false;
    }
    const url = URL.createObjectURL(file);
    const playable = !CONVERTED.test(file.name);
    const before = video;
    // The preview reads the length from the author's own file; an AVI or MKV is not shown
    const length = new Promise<number | null>((resolve) => {
      lengthRead.current = resolve;
      window.setTimeout(() => resolve(null), playable ? LENGTH_WAIT_MS : 0);
    });
    setVideo({ stage: "uploading", fileName: file.name, preview: playable ? url : null });
    if (!playable) URL.revokeObjectURL(url);
    const seconds = await length;
    lengthRead.current = null;
    const sent = await uploadVideo(session.token, owner.id, file, seconds);
    if (sent.ok) {
      setVideo({ stage: "saved", video: sent.data, preview: playable ? url : null });
      return true;
    }
    if (playable) URL.revokeObjectURL(url);
    // The old preview was let go when this one began: keep the old video, without it
    setVideo(before.stage === "saved" ? { ...before, preview: null } : { stage: "empty" });
    setVideoError(uploadError(sent.error.status, file.name));
    return false;
  }

  const busy =
    video.stage === "uploading" || (video.stage === "saved" && video.video.status !== "ready");
  return {
    video,
    videoError,
    busy,
    pick,
    watch,
    onLength: (seconds: number | null) => lengthRead.current?.(seconds),
  };
}
