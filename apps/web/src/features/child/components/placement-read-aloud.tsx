import { Button } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { MicIcon, StopIcon } from "@/shared/components/dashboard-icons";
import { clock } from "@/features/child/utils/session-state";
import { useRecorder } from "@/shared/hooks/use-recorder";
import { useI18n } from "@/shared/i18n/locale-data";
import { type PlacementReading, type UnclearReason } from "@/shared/api/placement-api";

type ReadAloudProps = {
  item: PlacementReading;
  /** The last reading is being checked. */
  checking: boolean;
  /** The reading, also when its time ran out; null when nothing was recorded before it did. */
  onRead: (audio: Blob | null) => void;
  /** The child goes on without the microphone. */
  onWithoutMic: () => void;
};

type UnclearText = "notHeard" | "unreadable" | "noisy" | "tooLong" | "timedOut" | "aiUnavailable";

/** The gentle line for each reason a recording was not a reading. The AI service's is not the child's. */
const UNCLEAR_TEXT: Record<UnclearReason, UnclearText | null> = {
  silent: "notHeard",
  too_short: "notHeard",
  empty: "notHeard",
  unreadable: "unreadable",
  too_noisy: "noisy",
  too_long: "tooLong",
  timed_out: "timedOut",
  ai_unavailable: "aiUnavailable",
  // Only ever closes an item, so it is never shown
  no_microphone: null,
};

/**
 * The button under a word or an ayah to read (placement test): "Let’s read aloud", then Stop, with the
 * Quran planet's recorder. At the item's time the reading stops by itself and what was recorded is
 * sent. A recording that was not a reading comes back with why, said gently; after three, or with
 * the microphone off, the child can go on without it, so the test never keeps them.
 */
export function ReadAloud({ item, checking, onRead, onWithoutMic }: ReadAloudProps) {
  const { dict } = useI18n();
  const t = dict.placement;
  const [recording, setRecording] = useState(false);
  const [micOff, setMicOff] = useState(false);
  const recorder = useRecorder((audio) => {
    setRecording(false);
    onRead(audio);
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
    // Stopped with nothing recorded: sent empty, so it comes back as not heard (not a time-out)
    onRead((await recorder.stop()) ?? new Blob([], { type: "audio/webm" }));
  }

  const unclear = item.unclear && UNCLEAR_TEXT[item.unclear.reason];
  const status = checking
    ? t.checking
    : micOff
      ? t.micOff
      : recording
        ? t.recording.replace("{time}", clock(recorder.seconds))
        : unclear
          ? t.unclear[unclear]
          : item.readAgain
            ? t.readAgain
            : "";

  return (
    <div className="flex w-full flex-col items-center gap-3 tablet:gap-4">
      <p
        role="status"
        className="min-h-7 text-center text-lg font-medium text-ink phone-landscape:leading-6 tablet:text-xl desktop:min-h-8 desktop:text-2xl"
      >
        {status}
      </p>
      {/* On a phone held sideways the two buttons share a row: stacked, the second is off the screen. */}
      <div className="flex w-full flex-col gap-3 phone-landscape:flex-row tablet:gap-4">
        <Button
          fullWidth
          variant={recording ? "fun" : "primary"}
          loading={checking}
          onClick={() => void (recording ? stop() : record())}
        >
          {recording ? <StopIcon className="size-6" /> : <MicIcon className="size-6" />}
          {recording ? t.stop : t.record}
        </Button>
        {(micOff || item.offerWithoutMicrophone) && !checking && !recording && (
          <Button fullWidth variant="secondary" onClick={onWithoutMic}>
            {t.withoutMic}
          </Button>
        )}
      </div>
    </div>
  );
}
