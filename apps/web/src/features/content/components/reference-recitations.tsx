import { AlertBanner, Button, SelectField, Skeleton, StatusBadge } from "@tibyan/ui";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  type ReferenceAyah,
  type ReferenceSurah,
  type ReferenceSurahRow,
  type ReferenceWord,
  type UploadFailure,
  getReferenceSurah,
  isMp3,
  listReferenceSurahs,
  uploadFailure,
  uploadReferenceAyah,
} from "@/features/content/api/recitation-api";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiUrl } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";

// The reciter's recitation of each surah, under the Quran plans (no design from Ola yet): the content
// admin picks a surah and uploads one mp3 per ayah. The AI service checks each file (its words, then
// when each word is said); a file that did not pass is not kept, and the page says why. Each word of
// a kept file plays on its own, to hear that its timing is right. A surah whose every ayah has a file
// can be chosen in the plans (docs/contracts/reference-recitations.md).

const CARD = "flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6";
const SUBTITLE = "text-[13px] leading-5 font-medium text-ink-muted";
const AYAH_CARD = "flex flex-col gap-3 rounded-card border border-line p-3 md:p-4";
const WORD_BUTTON = `min-h-control rounded-button border border-line px-3 text-lg text-ink hover:bg-secondary ${FOCUS_RING}`;
const TANZIL = "https://tanzil.net";

/** The signed-in token, or null. */
function tokenNow(): string | null {
  const session = getSession();
  return session.status === "signed-in" ? session.token : null;
}

/** The surah's state: comes with the app, in the app, or how many ayat have a file. */
function SurahBadge({ row }: { row: ReferenceSurahRow }) {
  const r = useI18n().dict.contentAdmin.add.recitations;
  if (row.bundled) return <StatusBadge tone="info">{r.bundled}</StatusBadge>;
  if (row.inApp) return <StatusBadge tone="success">{r.inApp}</StatusBadge>;
  return (
    <StatusBadge tone={row.uploaded > 0 ? "warning" : "neutral"}>
      {r.uploadedOf.replace("{count}", String(row.uploaded)).replace("{total}", String(row.ayat))}
    </StatusBadge>
  );
}

/** Plays one word of the ayah's file: from its start, stopped at its end. */
function useWordPlayer() {
  const audio = useRef<HTMLAudioElement>(null);
  const stopAt = useRef<number | null>(null);
  const play = useCallback((word: ReferenceWord) => {
    const element = audio.current;
    if (!element || word.startMs === null || word.endMs === null) return;
    stopAt.current = word.endMs / 1000;
    element.currentTime = word.startMs / 1000;
    void element.play();
  }, []);
  const onTimeUpdate = useCallback(() => {
    const element = audio.current;
    if (element && stopAt.current !== null && element.currentTime >= stopAt.current) {
      element.pause();
      stopAt.current = null;
    }
  }, []);
  return { audio, play, onTimeUpdate };
}

/** The reason a file was not kept, in words. */
function FailureNote({ failure }: { failure: UploadFailure }) {
  const r = useI18n().dict.contentAdmin.add.recitations;
  const text = r.problems[failure.problem];
  const words = "wordsDiffer" in failure && failure.wordsDiffer.length > 0;
  return (
    <AlertBanner tone="danger">
      {words ? `${text} ${r.wordsDiffer.replace("{words}", failure.wordsDiffer.join(", "))}` : text}
    </AlertBanner>
  );
}

/** One ayah with its recitation. */
function AyahRow({
  surah,
  ayah,
  canUpload,
  onUploaded,
}: {
  surah: number;
  ayah: ReferenceAyah;
  canUpload: boolean;
  onUploaded: (ayah: ReferenceAyah, surahInApp: boolean) => void;
}) {
  const r = useI18n().dict.contentAdmin.add.recitations;
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<UploadFailure | null>(null);
  const player = useWordPlayer();

  async function upload(file: File | undefined) {
    const token = tokenNow();
    if (!file || !token) return;
    if (!isMp3(file)) {
      setFailure({ problem: "notMp3" });
      return;
    }
    setBusy(true);
    setFailure(null);
    const result = await uploadReferenceAyah(token, surah, ayah.ayah, file);
    setBusy(false);
    if (result.ok) onUploaded(result.data.ayah, result.data.surahInApp);
    else setFailure(uploadFailure(result));
  }

  return (
    <li className={AYAH_CARD} aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="leading-6 font-bold text-ink">
          {r.ayah.replace("{number}", String(ayah.ayah))}
        </h4>
        {ayah.hasFile ? (
          <StatusBadge tone="success">{r.hasFile}</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">{r.noFile}</StatusBadge>
        )}
      </div>
      <p dir="rtl" lang="ar" className="text-xl leading-10 text-ink">
        {ayah.text}
      </p>
      {ayah.hasFile && ayah.audioUrl && (
        <div className="flex flex-col gap-2">
          <audio
            ref={player.audio}
            controls
            preload="none"
            src={apiUrl(ayah.audioUrl)}
            onTimeUpdate={player.onTimeUpdate}
            className="w-full"
          >
            <track kind="captions" />
          </audio>
          <p className={SUBTITLE}>{r.playWords}</p>
          <div dir="rtl" className="flex flex-wrap gap-2">
            {ayah.words.map((word) => (
              <button
                key={word.position}
                type="button"
                lang="ar"
                className={WORD_BUTTON}
                onClick={() => player.play(word)}
              >
                {word.text}
              </button>
            ))}
          </div>
        </div>
      )}
      {failure && <FailureNote failure={failure} />}
      {canUpload && (
        <div className="flex flex-wrap items-center gap-3">
          {/* The browser's own file button speaks its language, not the page's: ours opens it */}
          <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
            {ayah.hasFile ? r.replace : r.upload}
          </Button>
          <input
            ref={input}
            id={inputId}
            type="file"
            accept="audio/mpeg,.mp3"
            disabled={busy}
            aria-hidden="true"
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              void upload(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          {busy && <span className={SUBTITLE}>{r.checking}</span>}
        </div>
      )}
    </li>
  );
}

/** The ayat of a surah, each with its recitation. */
function SurahAyat({
  surah,
  onChanged,
}: {
  surah: number;
  onChanged: (surahInApp: boolean) => void;
}) {
  const r = useI18n().dict.contentAdmin.add.recitations;
  const [state, setState] = useState<ReferenceSurah | "loading" | "failed">("loading");
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    const token = tokenNow();
    if (!token) return;
    let live = true;
    setState("loading");
    setJoined(false);
    void getReferenceSurah(token, surah).then((result) => {
      if (live) setState(result.ok ? result.data.surah : "failed");
    });
    return () => {
      live = false;
    };
  }, [surah]);

  if (state === "loading") return <Skeleton className="h-40 w-full" />;
  if (state === "failed") return <AlertBanner tone="danger">{r.loadFailed}</AlertBanner>;

  function uploaded(ayah: ReferenceAyah, surahInApp: boolean) {
    setState((now) =>
      typeof now === "string"
        ? now
        : {
            ...now,
            inApp: surahInApp,
            ayat: now.ayat.map((one) => (one.ayah === ayah.ayah ? ayah : one)),
          },
    );
    if (surahInApp) setJoined(true);
    onChanged(surahInApp);
  }

  return (
    <div className="flex flex-col gap-3">
      {state.bundled && <AlertBanner tone="info">{r.bundledNote}</AlertBanner>}
      {joined && <AlertBanner tone="success">{r.joined}</AlertBanner>}
      <ol className="flex flex-col gap-3">
        {state.ayat.map((ayah) => (
          <AyahRow
            key={ayah.ayah}
            surah={state.surah}
            ayah={ayah}
            canUpload={!state.bundled}
            onUploaded={uploaded}
          />
        ))}
      </ol>
    </div>
  );
}

/** Under the Quran plans: the reciter's file of every ayah, surah by surah. */
export function ReferenceRecitations({ onSurahReady }: { onSurahReady?: () => void }) {
  const { dict, locale } = useI18n();
  const r = dict.contentAdmin.add.recitations;
  const selectId = useId();
  const [rows, setRows] = useState<ReferenceSurahRow[] | "loading" | "failed">("loading");
  const [surah, setSurah] = useState<number | null>(null);

  const load = useCallback(async () => {
    const token = tokenNow();
    if (!token) return;
    const result = await listReferenceSurahs(token);
    setRows(result.ok ? result.data.surahs : "failed");
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const chosen = typeof rows === "string" ? undefined : rows.find((row) => row.surah === surah);
  return (
    <section className={CARD} aria-label={r.title}>
      <div className="flex flex-col gap-1">
        <h2 className="text-xl leading-7 font-bold text-ink">{r.title}</h2>
        <p className={SUBTITLE}>{r.subtitle}</p>
        <p className={SUBTITLE}>
          {r.textFrom}{" "}
          <a
            href={TANZIL}
            target="_blank"
            rel="noreferrer"
            className={`rounded-sm font-bold text-link underline ${FOCUS_RING}`}
          >
            {r.tanzil}
          </a>
        </p>
      </div>
      {rows === "loading" && <Skeleton className="h-12 w-full" />}
      {rows === "failed" && (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => void load()}>
              {dict.contentAdmin.add.plans.retry}
            </Button>
          }
        >
          {r.loadFailed}
        </AlertBanner>
      )}
      {typeof rows !== "string" && (
        <>
          <SelectField
            id={selectId}
            label={r.surah}
            value={surah === null ? "" : String(surah)}
            onChange={(event) => setSurah(Number(event.target.value) || null)}
            options={[
              { value: "", label: r.chooseSurah },
              ...rows.map((row) => ({
                value: String(row.surah),
                label: `${row.surah}. ${locale === "ar" ? row.nameAr : row.nameEn} (${row.uploaded}/${row.ayat})`,
              })),
            ]}
          />
          {chosen && (
            <div className="self-start">
              <SurahBadge row={chosen} />
            </div>
          )}
          {surah !== null && (
            <SurahAyat
              surah={surah}
              onChanged={(surahInApp) => {
                void load();
                if (surahInApp) onSurahReady?.();
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
