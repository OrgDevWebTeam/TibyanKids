import { Button } from "@tibyan/ui";
import { useState } from "react";
import { AudioClip } from "@/shared/components/audio-clip";
import { MicIcon } from "@/shared/components/dashboard-icons";
import { useRecorder } from "@/shared/hooks/use-recorder";
import { fill, isolate } from "@/shared/utils/session-format";
import { useI18n } from "@/shared/i18n/locale-data";
import { clock } from "@/shared/utils/waveform";

/** The longest voice note: far under the 5 MB the API takes. */
const MAX_SECONDS = 120;

/**
 * The teacher's voice for the parent, with the written note or in its place: record, listen to it,
 * record again or delete it. It is sent with the decision, and is lost when the page is left.
 */
export function VoiceRecorder({
  childName,
  voice,
  onVoice,
  recording,
  onRecording,
}: {
  childName: string;
  voice: Blob | undefined;
  onVoice: (voice: Blob | undefined) => void;
  /** The microphone is on: the review cannot be sent until it is stopped. */
  recording: boolean;
  onRecording: (recording: boolean) => void;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.recitation.voice;
  const [problem, setProblem] = useState<"denied" | "unsupported" | "empty">();
  // A new recording is a new clip
  const [take, setTake] = useState(0);

  function finish(audio: Blob | null) {
    onRecording(false);
    if (!audio) return setProblem("empty");
    setTake((value) => value + 1);
    onVoice(audio);
  }
  const recorder = useRecorder(finish, MAX_SECONDS);

  async function start() {
    setProblem(undefined);
    const result = await recorder.start();
    if (result === "recording") {
      onVoice(undefined);
      onRecording(true);
    } else {
      setProblem(result);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-card border border-line bg-surface-muted p-4">
      <div className="flex flex-col">
        <h3 className="leading-6 font-bold text-ink">{t.title}</h3>
        <p className="text-sm leading-5 font-medium text-ink-muted">
          {fill(t.hint, { child: isolate(childName) })}
        </p>
      </div>
      {recording ? (
        <div className="flex flex-wrap items-center gap-3">
          <span
            role="status"
            className="me-auto flex items-center gap-2 leading-6 font-bold text-ink"
          >
            <span
              aria-hidden="true"
              className="size-3 animate-pulse rounded-full bg-danger motion-reduce:animate-none"
            />
            {t.recording}
          </span>
          <span dir="ltr" className="text-sm font-bold text-ink-muted tabular-nums">
            {fill(t.time, { time: clock(recorder.seconds), max: clock(MAX_SECONDS) })}
          </span>
          <Button
            variant="ghost"
            onClick={() => {
              recorder.cancel();
              onRecording(false);
            }}
          >
            {t.cancel}
          </Button>
          <Button onClick={() => void recorder.stop().then(finish)}>{t.stop}</Button>
        </div>
      ) : voice ? (
        <>
          <AudioClip
            key={take}
            load={() => Promise.resolve({ ok: true, data: voice })}
            playLabel={t.play}
            pauseLabel={t.pause}
          />
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => void start()}>
              {t.again}
            </Button>
            <Button variant="ghost" onClick={() => onVoice(undefined)}>
              {t.remove}
            </Button>
          </div>
        </>
      ) : (
        <Button variant="secondary" onClick={() => void start()} className="self-start">
          <MicIcon className="size-5 shrink-0" />
          {t.record}
        </Button>
      )}
      {problem && (
        <p role="alert" className="text-sm leading-5 font-medium text-danger">
          {t.problems[problem]}
        </p>
      )}
    </div>
  );
}
