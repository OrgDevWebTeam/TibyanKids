import { AlertBanner, Button, Skeleton, StatusBadge } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import {
  type ArabicItem,
  type LetterRecording,
  type VoiceTake,
  approveVoice,
  letterRecording,
  listVoiceTakes,
  makeVoiceTakes,
  takeAudio,
  uploadLetterRecording,
} from "@/features/content/api/arabic-items-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { SUBTITLE, tokenNow } from "./item-parts";

/** A take: plays it (fetched with the sign-in), and approves it. */
function TakeRow({
  take,
  onApprove,
  busy,
}: {
  take: VoiceTake;
  onApprove: () => void;
  busy: boolean;
}) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const audio = useRef<HTMLAudioElement | null>(null);
  async function play() {
    const token = tokenNow();
    if (!token) return;
    if (!audio.current) {
      const url = await takeAudio(token, take);
      if (!url) return;
      audio.current = new Audio(url);
    }
    audio.current.currentTime = 0;
    void audio.current.play();
  }
  const heard =
    take.heardRight === null ? (
      <StatusBadge tone="neutral">{a.notChecked}</StatusBadge>
    ) : take.heardRight ? (
      <StatusBadge tone="success">{a.heardRight}</StatusBadge>
    ) : (
      <StatusBadge tone="warning">{a.notHeard}</StatusBadge>
    );
  return (
    <li className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1 md:grid-cols-[6rem_1fr_auto_auto]">
      <span className="leading-6 font-bold text-ink">
        {a.take.replace("{number}", String(take.seed))}
      </span>
      <span className="col-span-3 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1">
        {heard}
      </span>
      <Button variant="secondary" onClick={() => void play()}>
        {a.play}
      </Button>
      <Button onClick={onApprove} disabled={busy}>
        {a.approve}
      </Button>
    </li>
  );
}

/** The item's voices: listen, make new ones, choose one. */
export function VoicePanel({ item, onApproved }: { item: ArabicItem; onApproved: () => void }) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const [takes, setTakes] = useState<VoiceTake[] | null>(null);
  const [busy, setBusy] = useState<"making" | "approving" | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const token = tokenNow();
    if (!token) return;
    let live = true;
    void listVoiceTakes(token, item.code).then((result) => {
      if (live) setTakes(result.ok ? result.data.takes : []);
    });
    return () => {
      live = false;
    };
  }, [item.code]);

  async function make() {
    const token = tokenNow();
    if (!token) return;
    setBusy("making");
    setFailed(false);
    const result = await makeVoiceTakes(token, item.code);
    setBusy(null);
    if (result.ok) setTakes(result.data.takes);
    else setFailed(true);
  }

  async function approve(seed: number) {
    const token = tokenNow();
    if (!token) return;
    setBusy("approving");
    setFailed(false);
    const result = await approveVoice(token, item.code, seed);
    setBusy(null);
    if (result.ok) onApproved();
    else setFailed(true);
  }

  return (
    <div
      className="flex flex-col gap-3 rounded-card bg-surface-muted p-3"
      aria-busy={busy !== null}
    >
      <p className={SUBTITLE}>{a.voiceIntro}</p>
      {takes === null && <Skeleton className="h-10 w-full" />}
      {takes !== null && takes.length > 0 && (
        <ul className="flex flex-col gap-2">
          {takes.map((take) => (
            <TakeRow
              key={take.seed}
              take={take}
              busy={busy !== null}
              onApprove={() => void approve(take.seed)}
            />
          ))}
        </ul>
      )}
      {failed && <AlertBanner tone="danger">{a.voiceFailed}</AlertBanner>}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => void make()} disabled={busy !== null}>
          {takes && takes.length > 0 ? a.moreTakes : a.makeTakes}
        </Button>
        {busy === "making" && <span className={SUBTITLE}>{a.making}</span>}
      </div>
    </div>
  );
}

/** One recording of a letter: choose its file, and listen to it. */
export function RecordingRow({
  item,
  kind,
  onUploaded,
}: {
  item: ArabicItem;
  kind: LetterRecording;
  onUploaded: () => void;
}) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const input = useRef<HTMLInputElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const uploaded = item.recordings?.[kind] ?? false;
  const label = a.recordings[kind];

  async function upload(file: File | undefined) {
    const token = tokenNow();
    if (!file || !token) return;
    setBusy(true);
    setProblem(null);
    const result = await uploadLetterRecording(token, item.code, kind, file);
    setBusy(false);
    audio.current = null;
    if (result.ok) onUploaded();
    else if (result.error.status === 415) setProblem(a.recordings.notAudio);
    else if (result.error.status === 413) setProblem(a.recordings.tooLarge);
    else setProblem(a.recordings.failed);
  }

  async function play() {
    const token = tokenNow();
    if (!token) return;
    if (!audio.current) {
      const url = await letterRecording(token, item.code, kind);
      if (!url) return;
      audio.current = new Audio(url);
    }
    audio.current.currentTime = 0;
    void audio.current.play();
  }

  return (
    <li className="flex flex-col gap-2" aria-busy={busy}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-32 flex-1 leading-6 font-bold text-ink">{label}</span>
        <input
          ref={input}
          type="file"
          accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,.mp3,.m4a,.wav"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            void upload(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        {uploaded && (
          <Button
            variant="secondary"
            aria-label={a.recordings.playLabel.replace("{recording}", label)}
            onClick={() => void play()}
          >
            {a.play}
          </Button>
        )}
        <Button
          variant={uploaded ? "secondary" : "primary"}
          loading={busy}
          aria-label={(uploaded ? a.recordings.replaceLabel : a.recordings.uploadLabel).replace(
            "{recording}",
            label,
          )}
          onClick={() => input.current?.click()}
        >
          {uploaded ? a.recordings.replace : a.recordings.upload}
        </Button>
      </div>
      {problem && <AlertBanner tone="danger">{problem}</AlertBanner>}
    </li>
  );
}
