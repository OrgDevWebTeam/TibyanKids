import type { SessionState, SessionScreen } from "@/features/child/utils/session-state";
import type { RefObject } from "react";
import {
  LoaderCircleIcon,
  MicIcon,
  PauseIcon,
  PlayIcon,
  StopIcon,
} from "@/shared/components/dashboard-icons";
import { HouseGlyph } from "@/features/child/components/lesson/story-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { type Playback, AyahControl } from "./ayah-parts";

/** The screens on which the child can play the recitation again. */
const CAN_LISTEN: SessionScreen[] = [
  "listen-first",
  "ayah",
  "mic-off",
  "correct",
  "incorrect",
  "record-again",
  "read-again",
  "not-sure",
  "moved-on",
];

/** The screens on which Record starts a recording. */
const CAN_RECORD: SessionScreen[] = ["ayah", "mic-off", "incorrect", "record-again", "read-again"];

type ListenControlsProps = {
  leave: RefObject<HTMLDialogElement | null>;
  showNotice: boolean;
  listening: boolean;
  playback: Playback;
  source: string | null;
  speaking: boolean;
  state: SessionState;
  listen: () => void;
  recording: boolean;
  stop: () => Promise<void>;
  record: () => Promise<void>;
};

/** The buttons that play the ayah and record the child. */
export function ListenControls({
  leave,
  showNotice,
  listening,
  playback,
  source,
  speaking,
  state,
  listen,
  recording,
  stop,
  record,
}: ListenControlsProps) {
  const { dict } = useI18n();
  const t = dict.quran;
  return (
    <div className="mp-console">
      <button type="button" className="mp-home" onClick={() => leave.current?.showModal()}>
        <HouseGlyph className="mp-home-glyph" />
        {dict.story.manners.home}
      </button>
      <div className="qp-controls" inert={showNotice || undefined}>
        <AyahControl
          caption={listening ? t.listeningCaption : t.listen}
          icon={
            playback === "loading" ? (
              <LoaderCircleIcon className="qp-control-glyph qp-spin" />
            ) : playback === "playing" ? (
              <PauseIcon className="qp-control-glyph" />
            ) : (
              <PlayIcon className="qp-control-glyph" />
            )
          }
          active={listening}
          pressed={listening}
          // The child waits while the pet speaks; muting it ends that.
          disabled={!source || speaking || !CAN_LISTEN.includes(state.screen)}
          onClick={listen}
        />
        <AyahControl
          caption={recording ? t.stop : t.record}
          icon={
            recording ? (
              <StopIcon className="qp-control-glyph" />
            ) : (
              <MicIcon className="qp-control-glyph" />
            )
          }
          active={recording}
          disabled={!recording && (listening || speaking || !CAN_RECORD.includes(state.screen))}
          onClick={() => void (recording ? stop() : record())}
        />
      </div>
    </div>
  );
}
