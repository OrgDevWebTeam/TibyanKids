import { Button } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { MicIcon, StopIcon } from "@/features/dashboard/dashboard-icons";
import { clock } from "@/features/quran/session-state";
import { useRecorder } from "@/features/quran/use-recorder";
import { useI18n } from "@/i18n/locale-data";
import { type PlacementReading } from "@/features/placement/placement-api";

type ReadAloudProps = {
  item: PlacementReading;
  /** The last reading is being checked. */
  checking: boolean;
  /** The reading, or null when none came: its time ran out. */
  onRead: (audio: Blob | null) => void;
  /** The microphone is off and the child goes on without it. */
  onWithoutMic: () => void;
};

/**
 * The button under a word or an ayah to read (placement test): "Let’s read aloud", then Stop, with the
 * Quran planet's recorder. The reading stops by itself at the item's time, and then counts as not heard.
 * A child whose microphone stays off can go on without it, so the test never keeps them.
 */
export function ReadAloud({ item, checking, onRead, onWithoutMic }: ReadAloudProps) {
  const { dict } = useI18n();
  const t = dict.placement;
  const [recording, setRecording] = useState(false);
  const [micOff, setMicOff] = useState(false);
  const recorder = useRecorder(() => {
    setRecording(false);
    onRead(null);
  }, item.seconds);
  const { cancel } = recorder;

  // Another item: the recording of the one before is dropped.
  useEffect(() => {
    cancel();
    setRecording(false);
  }, [item.code, cancel]);

  async function record() {
    setMicOff(false);
    if ((await recorder.start()) === "recording") setRecording(true);
    else setMicOff(true);
  }

  async function stop() {
    setRecording(false);
    const audio = await recorder.stop();
    if (audio) onRead(audio);
  }

  return (
    <div className="flex w-full flex-col items-center gap-3 tablet:gap-4">
      <p role="status" className="min-h-6 text-center font-medium text-ink-muted">
        {checking
          ? t.checking
          : micOff
            ? t.micOff
            : recording
              ? t.recording.replace("{time}", clock(recorder.seconds))
              : item.readAgain
                ? t.readAgain
                : ""}
      </p>
      <Button
        fullWidth
        variant={recording ? "fun" : "primary"}
        loading={checking}
        onClick={() => void (recording ? stop() : record())}
      >
        {recording ? <StopIcon className="size-6" /> : <MicIcon className="size-6" />}
        {recording ? t.stop : t.record}
      </Button>
      {micOff && !checking && (
        <Button fullWidth variant="secondary" onClick={onWithoutMic}>
          {t.withoutMic}
        </Button>
      )}
    </div>
  );
}
