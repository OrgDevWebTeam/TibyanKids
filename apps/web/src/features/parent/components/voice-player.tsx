import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon } from "@/shared/components/dashboard-icons";
import { getVoice } from "@/features/parent/api/messages-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

// The voice's bars: drawn, not measured.
const BARS = [10, 18, 8, 22, 14, 26, 12, 20, 9, 24, 16, 11, 22, 8, 18, 13, 24, 10, 16, 8];

/** Seconds as minutes and seconds. */
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** The voice message: play and pause, the bars, and its length once it is loaded. */
export function VoicePlayer({
  childId,
  teacherId,
  messageId,
}: {
  childId: string;
  teacherId: string;
  messageId: string;
}) {
  const { dict } = useI18n();
  const t = dict.dashboard.teacherCard;
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [length, setLength] = useState<number>();
  const [failed, setFailed] = useState(false);

  // Leaving the page stops the voice and frees it.
  useEffect(
    () => () => {
      const player = audio.current;
      if (!player) return;
      player.pause();
      URL.revokeObjectURL(player.src);
    },
    [],
  );

  async function toggle() {
    const player = audio.current;
    if (player) {
      if (playing) player.pause();
      else void player.play().catch(() => setFailed(true));
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    const voice = await getVoice(session.token, childId, teacherId, messageId);
    if (!voice.ok) return setFailed(true);
    const next = new Audio(URL.createObjectURL(voice.data));
    next.onplay = () => setPlaying(true);
    next.onpause = () => setPlaying(false);
    next.onloadedmetadata = () => {
      if (Number.isFinite(next.duration)) setLength(next.duration);
    };
    audio.current = next;
    void next.play().catch(() => setFailed(true));
  }

  if (failed) {
    return (
      <p role="alert" className="text-sm leading-[22px] font-medium text-ink-muted">
        {t.voiceFailed}
      </p>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-full bg-surface p-1.5 pe-4">
      <button
        type="button"
        aria-label={playing ? t.pause : t.play}
        onClick={() => void toggle()}
        className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-on-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {playing ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4 fill-current" />}
      </button>
      <span aria-hidden="true" className="flex h-7 flex-1 items-center justify-between gap-0.5">
        {BARS.map((height, index) => (
          <span
            key={index}
            className="w-0.5 rounded-full bg-primary/50"
            style={{ height: `${height}px` }}
          />
        ))}
      </span>
      {length !== undefined && (
        <span dir="ltr" className="text-caption font-bold text-ink-muted">
          {clock(length)}
        </span>
      )}
    </div>
  );
}
