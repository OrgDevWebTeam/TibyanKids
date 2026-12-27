import { useCallback, useEffect, useRef, useState } from "react";

// The child's recitation of one ayah, recorded in the browser (MediaRecorder, no library).
// The microphone is asked for on the first tap of "Tap to record", and released after each
// recording so the browser stops showing it in use. A refusal shows "Ask a parent to turn on the
// microphone" (Figma "Child World · 6–8", section 16, state 04b).

/** A recording longer than this stops on its own: an ayah of the prototype takes a few seconds. */
export const MAX_RECORDING_SECONDS = 60;

export type StartResult = "recording" | "denied" | "unsupported";

/** The first audio type this browser can record, or "" to let it choose. */
export function recordingType(
  isSupported: (type: string) => boolean = (type) => MediaRecorder.isTypeSupported(type),
): string {
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find(isSupported) ?? "";
}

/**
 * onAutoStop: the recording stopped on its own at `maxSeconds`, with what was recorded, or null when
 * nothing was.
 */
export function useRecorder(
  onAutoStop: (audio: Blob | null) => void,
  maxSeconds = MAX_RECORDING_SECONDS,
) {
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const [seconds, setSeconds] = useState(0);
  const autoStop = useRef(onAutoStop);
  autoStop.current = onAutoStop;

  const release = useCallback(() => {
    window.clearInterval(timer.current);
    timer.current = undefined;
    recorder.current?.stream.getTracks().forEach((track) => track.stop());
    recorder.current = null;
  }, []);

  // Leaving the screen while recording drops the recording and frees the microphone.
  useEffect(
    () => () => {
      if (recorder.current?.state === "recording") recorder.current.onstop = null;
      recorder.current?.stop();
      release();
    },
    [release],
  );

  const stop = useCallback(
    (): Promise<Blob | null> =>
      new Promise((resolve) => {
        const active = recorder.current;
        if (!active || active.state !== "recording") {
          resolve(null);
          return;
        }
        active.onstop = () => {
          const audio = new Blob(chunks.current, { type: active.mimeType || "audio/webm" });
          chunks.current = [];
          release();
          resolve(audio.size > 0 ? audio : null);
        };
        active.stop();
      }),
    [release],
  );

  const start = useCallback(async (): Promise<StartResult> => {
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return "unsupported";
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return "denied";
    }
    const type = recordingType();
    const active = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    chunks.current = [];
    active.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.current.push(event.data);
    };
    recorder.current = active;
    active.start();
    setSeconds(0);
    const startedAt = Date.now();
    timer.current = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(elapsed);
      if (elapsed >= maxSeconds) {
        // Once only: a later tick would find the recorder stopped, and say nothing was recorded
        window.clearInterval(timer.current);
        timer.current = undefined;
        void stop().then((audio) => autoStop.current(audio));
      }
    }, 250);
    return "recording";
  }, [stop, maxSeconds]);

  /** "Start again": drops what was recorded and frees the microphone. */
  const cancel = useCallback(() => {
    const active = recorder.current;
    if (active && active.state === "recording") {
      active.onstop = null;
      active.stop();
    }
    chunks.current = [];
    release();
    setSeconds(0);
  }, [release]);

  return { start, stop, cancel, seconds };
}
