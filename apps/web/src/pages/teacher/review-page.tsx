import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { useEffect, useId, useRef, useState } from "react";
import { Link, useLoaderData, useLocation, useNavigate } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import {
  ArrowBackIcon,
  CircleAlertIcon,
  PauseIcon,
  PlayIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { type Ayah, listAyat } from "@/features/quran/quran-api";
import { fill, happenedAt, isolate } from "@/features/sessions/session-format";
import { offeredDecisions, surahName } from "@/features/teacher/review-format";
import {
  type NoteDecision,
  type TeacherNote,
  decideNote,
  getNote,
  recordingUrl,
} from "@/features/teacher/teacher-api";
import { TEACHER_CARD } from "@/features/dashboard/teacher-frame";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// Review recording (Figma "Teacher Dashboard", section 7). The teacher listens to the child's
// recitation and decides how it went (POST /teacher/notes/:id/decision); the parent sees it in
// Quran progress. The note and the voice note to the parent have no API yet, so they are left out.
// The recording plays only while the platform lets teachers listen (TEACHER_RECORDING_ACCESS).

type Data = { ayat: Ayah[] };

/** The family time zone, where the child sent the recording. */
const FAMILY_TIME_ZONE = "Asia/Amman";

/** "Sent today, 4:12 PM" or "Sent Wed 2 Dec, 6:05 PM". */
const sentLine = (t: { sentToday: string; sentOn: string }, at: ReturnType<typeof happenedAt>) =>
  fill(at.today ? t.sentToday : t.sentOn, { day: at.day, time: at.time });

export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const ayat = await listAyat(session.token);
  return { ayat: ayat.ok ? ayat.data : [] };
}

/**
 * The recording chosen in the list, kept in the history entry (`location.state`), read fresh from
 * the API: another teacher may have reviewed it meanwhile. Undefined while it loads. It is read
 * again whenever the page's loader runs again (Try again on a failed page).
 */
function useChosenNote(loaded: Data): ApiResult<TeacherNote> | undefined {
  const noteId = (useLocation().state as { noteId?: string } | null)?.noteId;
  const [note, setNote] = useState<ApiResult<TeacherNote>>();
  useEffect(() => {
    const session = getSession();
    if (!noteId || session.status !== "signed-in") {
      setNote({ ok: false, error: { kind: "not-found" } });
      return;
    }
    let current = true;
    setNote(undefined);
    void getNote(session.token, noteId).then((result) => {
      if (current) setNote(result);
    });
    return () => {
      current = false;
    };
  }, [noteId, loaded]);
  return note;
}

export function Component() {
  const loaded = useLoaderData<Data>();
  const { ayat } = loaded;
  const note = useChosenNote(loaded);
  const { dict, locale } = useI18n();
  const t = dict.teacher.reviews;

  const back = (
    <Link
      to={`/${locale}/teacher/reviews${note?.ok && note.data.status === "closed" ? "?tab=reviewed" : ""}`}
      className={`inline-flex items-center gap-2 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 ${FOCUS_RING}`}
    >
      <ArrowBackIcon className="size-5 shrink-0 rtl:-scale-x-100" />
      {t.back}
    </Link>
  );

  if (!note) {
    return (
      <>
        <PageTitle title={t.title} />
        {back}
        <Skeleton className="h-64 w-full max-w-[760px]" />
      </>
    );
  }

  if (!note.ok) {
    return (
      <>
        <PageTitle title={t.title} />
        {back}
        {note.error.kind === "not-found" ? (
          <AlertBanner tone="info">{t.gone}</AlertBanner>
        ) : (
          <LoadFailed />
        )}
      </>
    );
  }

  const item = note.data;
  const name = item.child?.name ?? "";
  const surah = surahName(locale, ayat, item.surah);
  const title = fill(t.reviewTitle, {
    child: isolate(name),
    surah,
    ayah: String(item.ayah),
  });
  const text = ayat.find((a) => a.surah === item.surah && a.ayah === item.ayah)?.text;

  return (
    <>
      <PageTitle title={title} />
      <div className="flex flex-col gap-2">
        {back}
        <h1 className="text-[2rem] leading-12 font-bold text-ink">{title}</h1>
        <p className="leading-6 font-medium text-ink-muted">
          {sentLine(t, happenedAt(locale, item.createdAt, FAMILY_TIME_ZONE, new Date()))}
        </p>
      </div>

      <div className="flex max-w-[760px] flex-col gap-6">
        {/* Alert · Warning: why the recording is here. The tint has no dark value in the design
            system, so in the dark scene its text keeps the light theme’s ink. */}
        <div className="flex items-start gap-3 rounded-control border border-s-4 border-warning-fill bg-warning-tint p-4 text-ink in-data-[theme=dark]:text-[#1a1238]">
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-warning-fill text-ink in-data-[theme=dark]:text-[#1a1238]"
          >
            <CircleAlertIcon className="size-5" />
          </span>
          <div className="flex flex-col gap-0.5">
            <p className="leading-5 font-bold text-warning">{t.aiTitle}</p>
            <p className="leading-6 font-medium">{fill(t.aiBody, { child: isolate(name) })}</p>
          </div>
        </div>

        <section aria-labelledby="listen" className={TEACHER_CARD}>
          <h2 id="listen" className="leading-6 font-bold text-ink">
            {t.listen}
          </h2>
          <div className="flex flex-col gap-4 rounded-card bg-surface-muted p-4">
            <p className="text-sm leading-[22px] font-medium text-ink-muted">
              {fill(t.ayah, { surah, ayah: String(item.ayah) })}
            </p>
            {text && (
              // The text the API serves, never typed here. Amiri Quran is the design's font; it
              // is not in the app, so the browser's Arabic font shows until it is added.
              <p
                lang="ar"
                dir="rtl"
                className="font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif] text-[32px] leading-[1.7] text-ink"
              >
                {text}
              </p>
            )}
            <RecordingPlayer noteId={item.id} childName={name} available={item.hasRecording} />
          </div>
        </section>

        {item.status === "open" ? (
          <ReviewForm note={item} childName={name} />
        ) : (
          <AlertBanner tone="success">
            {fill(t.yourDecision, { decision: t.decisions[item.decision ?? "noted"] })}
          </AlertBanner>
        )}
      </div>
    </>
  );
}

/**
 * The player: one round button and decorative bars. The address is asked for when the teacher
 * presses play (it lasts a few minutes), never before, so opening the page does not count as
 * listening.
 */
function RecordingPlayer({
  noteId,
  childName,
  available,
}: {
  noteId: string;
  childName: string;
  available: boolean;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.reviews;
  const audio = useRef<HTMLAudioElement>(null);
  const [source, setSource] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(!available);

  useEffect(() => {
    if (source) void audio.current?.play().catch(() => setPlaying(false));
  }, [source]);

  async function toggle() {
    const element = audio.current;
    if (!element || busy) return;
    if (playing) {
      element.pause();
      return;
    }
    if (source) {
      void element.play().catch(() => setPlaying(false));
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setBusy(true);
    const result = await recordingUrl(session.token, noteId);
    setBusy(false);
    if (!result.ok) {
      setUnavailable(true);
      return;
    }
    setSource(result.data);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={fill(t.play, { child: isolate(childName) })}
          aria-pressed={playing}
          aria-disabled={unavailable ? "true" : undefined}
          onClick={() => !unavailable && void toggle()}
          className={`grid size-12 shrink-0 place-items-center rounded-full ${unavailable ? "bg-action-disabled text-action-disabled-text" : "bg-primary text-on-primary hover:bg-primary-hover"} ${FOCUS_RING}`}
        >
          {playing ? <PauseIcon className="size-5" /> : <PlayIcon className="size-5" />}
        </button>
        <span aria-hidden="true" className="flex h-8 flex-1 items-center gap-1 overflow-hidden">
          {BARS.map((height, index) => (
            <span
              key={index}
              className={`w-1 shrink-0 rounded-full ${playing ? "bg-primary" : "bg-[var(--tibyan-border)]"}`}
              style={{ height: `${height}%` }}
            />
          ))}
        </span>
      </div>
      {unavailable && (
        <p className="text-sm leading-[22px] font-medium text-ink-muted">
          {t.recordingUnavailable}
        </p>
      )}
      {/* A child's recitation has no captions: the ayah's text is shown above the player. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={audio}
        src={source}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          setPlaying(false);
          if (source) setUnavailable(true);
        }}
      />
    </div>
  );
}

/** The waveform's bars: decoration only, the same for every recording. */
const BARS = [
  30, 55, 40, 70, 50, 85, 60, 35, 65, 90, 45, 70, 30, 55, 80, 40, 60, 35, 75, 50, 30, 65, 45, 85,
  55, 35, 70, 40, 60, 30, 50, 75, 45, 65, 35, 55,
];

/** Your review: how the recitation was, then Send review or Skip for now. */
function ReviewForm({ note, childName }: { note: TeacherNote; childName: string }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.reviews;
  const navigate = useNavigate();
  const groupId = useId();
  const [choice, setChoice] = useState<NoteDecision>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"choose" | "failed" | "already-closed">();
  const options = offeredDecisions(note);

  async function send() {
    if (!choice) {
      setProblem("choose");
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in" || busy) return;
    setBusy(true);
    setProblem(undefined);
    const result = await decideNote(session.token, note.id, choice);
    setBusy(false);
    if (result === "sent") {
      void navigate(`/${locale}/teacher/reviews`, { state: { sentFor: childName } });
      return;
    }
    setProblem(result);
  }

  return (
    <section aria-labelledby={groupId} className={TEACHER_CARD}>
      <h2 id={groupId} className="leading-6 font-bold text-ink">
        {t.yourReview}
      </h2>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 leading-6 font-medium text-ink">{t.how}</legend>
        <div className="flex flex-wrap gap-3">
          {options.map((option) => (
            <label
              key={option}
              className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-control border px-4 py-2 leading-6 font-bold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${choice === option ? "border-2 border-primary bg-secondary text-on-secondary" : "border-[var(--tibyan-border)] bg-surface text-ink"}`}
            >
              <input
                type="radio"
                name="decision"
                value={option}
                checked={choice === option}
                onChange={() => {
                  setChoice(option);
                  setProblem(undefined);
                }}
                className="size-5 accent-[var(--tibyan-primary)]"
              />
              {t.decisions[option]}
            </label>
          ))}
        </div>
      </fieldset>
      {problem && (
        <AlertBanner tone={problem === "already-closed" ? "info" : "danger"}>
          {problem === "choose"
            ? t.chooseFirst
            : problem === "failed"
              ? t.sendFailed
              : t.alreadyClosed}
        </AlertBanner>
      )}
      <p className="text-sm leading-[22px] font-medium text-ink-muted">
        {fill(t.onlyParent, { child: isolate(childName) })}
      </p>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Link
          to={`/${locale}/teacher/reviews`}
          className={`inline-flex min-h-control items-center rounded-button px-6 leading-button font-bold text-on-secondary hover:bg-background ${FOCUS_RING}`}
        >
          {t.skip}
        </Link>
        <Button onClick={() => void send()} loading={busy} disabled={problem === "already-closed"}>
          {t.send}
        </Button>
      </div>
    </section>
  );
}
