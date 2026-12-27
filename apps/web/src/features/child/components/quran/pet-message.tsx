import type { ReactNode } from "react";
import {
  ClockIcon,
  HeadphonesIcon,
  LoaderCircleIcon,
  MicIcon,
  SparklesIcon,
  Volume2Icon,
} from "@/shared/components/dashboard-icons";
import { type SessionScreen, clock } from "@/features/child/utils/session-state";
import {
  type LineContext,
  type VoiceVersion,
  bubbleParts,
  lineText,
  linesFor,
} from "@/features/child/utils/pet-voice";
import { useI18n } from "@/shared/i18n/locale-data";

type PetMessageProps = {
  version: VoiceVersion;
  /** The welcome lines while the pet says them. */
  welcome?: string[];
  /** The child's name, for the welcome with it. */
  name: string;
  screen: SessionScreen;
  /** What the screen's lines depend on: the bubble shows what the pet says. */
  context: LineContext;
  listening: boolean;
  reminder: boolean;
  seconds: number;
};

/** The pet's chat bubble (status): the words it says, over the cockpit window's edge. */
export function PetMessage({
  version,
  welcome,
  name,
  screen,
  context,
  listening,
  reminder,
  seconds,
}: PetMessageProps) {
  const { dict } = useI18n();
  const sparkles = <SparklesIcon className="qp-say-glyph" />;
  const volume = <Volume2Icon className="qp-say-glyph" />;
  const words = (keys: string[]) =>
    bubbleParts(keys.map((key) => lineText(version, key, name)).join(" "));

  if (screen === "recording") {
    return (
      <Bubble lead={<span className="qp-live-dot" />} title={lineText(version, "recording")}>
        <span className="qp-say-body">
          {dict.quran.recording.replace("{time}", clock(seconds))}
        </span>
        <Waveform />
      </Bubble>
    );
  }
  if (screen === "listen-first" && listening) {
    return <Bubble lead={volume} {...words(["listening"])} />;
  }
  if (welcome) return <Bubble lead={sparkles} {...words(welcome)} />;
  if (reminder) {
    return <Bubble lead={<ClockIcon className="qp-say-glyph" />} {...words(["one-minute"])} />;
  }

  const said = words(linesFor(screen, context));
  switch (screen) {
    case "listen-first":
      return <Bubble lead={<HeadphonesIcon className="qp-say-glyph" />} {...said} />;
    case "ayah":
      return (
        <Bubble lead={context.failed ? sparkles : <MicIcon className="qp-say-glyph" />} {...said} />
      );
    case "mic-off":
      return <Bubble lead={<MicIcon className="qp-say-glyph" />} {...said} />;
    case "checking":
      return <Bubble lead={<LoaderCircleIcon className="qp-say-glyph qp-spin" />} {...said} />;
    case "correct":
    case "incorrect":
    case "record-again":
    case "read-again":
    case "not-sure":
    case "moved-on":
      return <Bubble lead={screen === "record-again" ? volume : sparkles} {...said} />;
    default:
      return null;
  }
}

type BubbleProps = { lead: ReactNode; title: string; body?: string; children?: ReactNode };

/** What the pet says. */
function Bubble({ lead, title, body, children }: BubbleProps) {
  return (
    // A new message pops in again.
    <div key={title} className="qp-bubble">
      <span aria-hidden="true" className="qp-say-lead">
        {lead}
      </span>
      <span className="qp-say-message">
        <span className="qp-say-title">{title}</span>
        {body && <span className="qp-say-body">{body}</span>}
        {children}
      </span>
      <span aria-hidden="true" className="qp-bubble-tail" />
    </div>
  );
}

const WAVE = [8, 14, 22, 12, 26, 18, 10, 20, 28, 14, 8, 16];

/** The moving bars while the child is heard. */
function Waveform() {
  return (
    <span aria-hidden="true" className="qp-wave cw-wave">
      {WAVE.map((height, index) => (
        <span key={index} style={{ height, animationDelay: `${index * 80}ms` }} />
      ))}
    </span>
  );
}
