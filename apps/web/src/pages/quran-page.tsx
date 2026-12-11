import { type AiFinding } from "@tibyan/contracts/ai";
import { buttonClasses } from "@tibyan/ui";
import { type ReactNode, useCallback, useEffect, useId, useReducer, useRef, useState } from "react";
import { Link, redirect, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import moonImage from "@/assets/auth/moon.png";
import {
  ClockIcon,
  CloseIcon,
  InfoIcon,
  LoaderCircleIcon,
  LockIcon,
  MicIcon,
  RotateCcwIcon,
  SparklesIcon,
} from "@/features/dashboard/dashboard-icons";
import {
  type Ayah,
  type QuranSession,
  countAttempt,
  getCurrentQuranSession,
  listAyat,
  startQuranSession,
  uploadRecitation,
} from "@/features/quran/quran-api";
import { chosenSurah } from "@/features/quran/quran-choice";
import {
  type SessionScreen,
  ayahWords,
  clock,
  noticeSeen,
  rememberNotice,
  sessionReducer,
  sessionSummary,
  startSession,
} from "@/features/quran/session-state";
import { useRecorder } from "@/features/quran/use-recorder";
import "@/features/story/child-world.css";
import { PlanetBadge } from "@/features/story/planet";
import { SpaceBackground } from "@/features/story/space-background";
import { useI18n } from "@/i18n/locale-data";
import { type ApiError } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// C-area Quran session (FE-01, FE-15, BE-02): Figma "Child World · 6–8", section 16, "Quran
// planet · Ayah session · ages 6–8 (dark)". The child recites a surah of the prototype ayah by
// ayah, for 10 minutes at most; each recording is checked by an AI model that may make mistakes,
// and the AI notice comes before the first one. The screens and their order are in
// session-state.ts. The reference recitation ("Listen to the Sheikh", "Listen to the word") is not
// built: it is not licensed for families, and the product has no sounds. XP has no API.

type QuranData = { childId: string; session: QuranSession; ayat: Ayah[] } | { error: ApiError };

export async function loader({ params }: LoaderFunctionArgs): Promise<QuranData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/profiles`);
  const today = `/${params.locale}/today`;

  const surah = chosenSurah();
  let started = surah ? await startQuranSession(session.token, child.id, surah) : undefined;
  // No surah chosen in this tab (a reload), or a session of another surah is still running:
  // the running one goes on.
  if (!started || (!started.ok && started.error.kind === "conflict")) {
    const current = await getCurrentQuranSession(session.token, child.id);
    if (!current.ok) return { error: current.error };
    if (!current.data) return redirect(today);
    started = { ok: true, data: current.data };
  }
  if (!started.ok) return { error: started.error };

  const ayat = await listAyat(session.token);
  if (!ayat.ok) return { error: ayat.error };
  return {
    childId: child.id,
    session: started.data,
    ayat: ayat.data.filter((ayah) => ayah.surah === started.data.surah),
  };
}

// The section's glass: white at 3% with a 16% border (world/glass/fill and border).
const GLASS = "border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] backdrop-blur-md";
const FOCUS = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";
// world/planet/quran in this section.
const QURAN = "#7c5cff";
const WARNING = "text-[#ffb020]";
const MUTED = "text-[#a99bdb]";

export function Component() {
  const data = useLoaderData<QuranData>();
  const { dict } = useI18n();

  return (
    <div className="child-world" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={dict.quran.planet} />
      {"error" in data ? (
        <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 px-4 py-8">
          <LoadFailed />
        </main>
      ) : (
        <Session key={data.session.id} {...data} />
      )}
    </div>
  );
}

const PICKED_UP: SessionScreen[] = ["ayah", "incorrect", "record-again", "mic-off"];

function Session({
  childId,
  session: first,
  ayat,
}: {
  childId: string;
  session: QuranSession;
  ayat: Ayah[];
}) {
  const { dict, locale } = useI18n();
  const t = dict.quran;
  const [state, dispatch] = useReducer(
    sessionReducer,
    { first, seen: noticeSeen(childId) },
    ({ first, seen }) => startSession(first, seen),
  );
  const [aboutOpen, setAboutOpen] = useState(false);
  const secondsLeft = useCountdown(state.session, state.screen === "ended");
  const sending = useRef(false);

  const ayah = ayat.find((item) => item.ayah === state.ayah);
  const surahName = ayah ? (locale === "ar" ? ayah.surahNameAr : ayah.surahNameEn) : "";
  const showNotice = state.screen === "notice" || aboutOpen;

  const send = useCallback(
    async (audio: Blob) => {
      const token = getSession();
      if (token.status !== "signed-in" || sending.current) return;
      sending.current = true;
      dispatch({ type: "record-stopped" });
      const checked = await uploadRecitation(token.token, childId, {
        audio,
        clientAttemptId: crypto.randomUUID(),
        surah: state.session.surah,
        ayah: state.ayah,
        level: "beginner",
      });
      if (!checked.ok) {
        dispatch({ type: "failed" });
      } else if (checked.data.kind === "record-again") {
        dispatch({ type: "record-again" });
      } else {
        const counted = await countAttempt(
          token.token,
          childId,
          state.session.id,
          checked.data.attemptId,
        );
        if (counted.ok) {
          dispatch({
            type: "checked",
            decision: checked.data.decision,
            findings: checked.data.findings,
            session: counted.data,
          });
        } else if (counted.error.kind === "conflict") {
          // The 10 minutes are over, or the session ended in another tab.
          const current = await getCurrentQuranSession(token.token, childId);
          dispatch({
            type: "ended",
            session: current.ok ? (current.data ?? undefined) : undefined,
          });
        } else {
          dispatch({ type: "failed" });
        }
      }
      sending.current = false;
    },
    [childId, state.session.id, state.session.surah, state.ayah],
  );

  const recorder = useRecorder((audio) => void send(audio));

  async function record() {
    const started = await recorder.start();
    dispatch({ type: started === "recording" ? "record-started" : "mic-denied" });
  }

  async function stop() {
    const audio = await recorder.stop();
    if (audio) void send(audio);
    else dispatch({ type: "record-cancelled" });
  }

  // The time is over: the recording in progress is dropped, and the summary shows.
  const { cancel } = recorder;
  useEffect(() => {
    if (secondsLeft > 0 || state.screen === "ended" || state.screen === "checking") return;
    cancel();
    dispatch({ type: "ended" });
  }, [secondsLeft, state.screen, cancel]);

  function acceptNotice() {
    rememberNotice(childId);
    setAboutOpen(false);
    dispatch({ type: "notice-accepted" });
  }

  const ended = state.screen === "ended";
  const warn = !ended && secondsLeft > 0 && secondsLeft <= 60;

  return (
    <>
      <main
        className="mx-auto flex min-h-dvh w-full max-w-[1440px] flex-col gap-4 px-4 py-4 md:gap-6 md:px-20 md:py-10"
        aria-hidden={showNotice || undefined}
        inert={showNotice || undefined}
      >
        {/* On phones the planet pill takes a row of its own under the close button and timer. */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={`/${locale}/today`}
            aria-label={dict.childMode.exit}
            className={`grid size-12 shrink-0 place-items-center rounded-full md:size-14 ${GLASS} ${FOCUS}`}
          >
            <CloseIcon className="size-6" />
          </Link>
          <div className="order-last flex min-w-0 basis-full justify-center sm:order-none sm:basis-auto">
            <div
              className={`flex min-w-0 items-center gap-2.5 rounded-full px-3 py-1.5 md:px-[18px] ${GLASS}`}
            >
              <PlanetBadge colour={QURAN} />
              <div className="flex min-w-0 flex-col">
                <span className="leading-6 font-bold whitespace-nowrap">{t.planet}</span>
                <span className={`truncate text-sm leading-5 font-medium ${MUTED}`}>
                  {ended
                    ? t.complete.replace("{surah}", surahName)
                    : t.position
                        .replace("{surah}", surahName)
                        .replace("{ayah}", String(state.ayah))
                        .replace("{total}", String(state.session.ayatInSurah))}
                </span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {/* The AI notice stays reachable after the first recording (gate 14). */}
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              aria-label={t.aboutChecker}
              className={`grid size-12 place-items-center rounded-full md:size-14 ${GLASS} ${FOCUS}`}
            >
              <InfoIcon className="size-6" />
            </button>
            <div
              className={`flex h-12 items-center gap-2 rounded-full px-[18px] md:h-14 ${GLASS} ${
                warn ? "border-2 border-[#ffb020]" : ""
              }`}
            >
              <ClockIcon className="size-6" />
              <span
                className={`min-w-[2.6rem] text-center leading-6 font-bold ${warn ? WARNING : ""}`}
              >
                <span className="sr-only">{t.timeLeft} </span>
                {clock(ended ? 0 : secondsLeft)}
              </span>
            </div>
          </div>
        </header>

        <section
          className={`flex flex-1 flex-col items-center justify-center gap-6 rounded-[28px] px-6 py-8 text-center md:rounded-[40px] ${GLASS}`}
        >
          {ended ? (
            <Summary session={state.session} />
          ) : (
            <>
              {warn && PICKED_UP.includes(state.screen) ? (
                <p className={`leading-6 font-bold ${WARNING}`}>{t.oneMinute}</p>
              ) : null}
              <AyahText
                text={ayah?.text ?? ""}
                practise={state.screen === "incorrect" ? state.findings : []}
              />
              <Status screen={state.screen} failed={state.failed} seconds={recorder.seconds} />
            </>
          )}
        </section>

        <div className="flex min-h-[112px] flex-wrap items-center justify-center gap-6 md:gap-[72px]">
          <Controls
            screen={state.screen}
            onRecord={() => void record()}
            onStop={() => void stop()}
            onCancel={() => {
              recorder.cancel();
              dispatch({ type: "record-cancelled" });
            }}
            onNext={() => dispatch({ type: "next" })}
          />
        </div>
      </main>
      {showNotice ? (
        <AiNotice onAccept={state.screen === "notice" ? acceptNotice : () => setAboutOpen(false)} />
      ) : null}
    </>
  );
}

/** Seconds left in the session, counted down here from what the API said last. */
function useCountdown(session: QuranSession, stopped: boolean) {
  const [deadline, setDeadline] = useState(() => Date.now() + session.secondsLeft * 1000);
  const [left, setLeft] = useState(session.secondsLeft);

  useEffect(() => {
    setDeadline(Date.now() + session.secondsLeft * 1000);
  }, [session]);

  useEffect(() => {
    if (stopped) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [deadline, stopped]);

  return left;
}

function AyahText({ text, practise }: { text: string; practise: AiFinding[] }) {
  const words = ayahWords(text, practise);
  return (
    // The text the API serves (docs/data), never typed here. Amiri Quran is the design's font;
    // it is not in the app, so the browser's Arabic font shows until it is added.
    <p
      lang="ar"
      dir="rtl"
      className="font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif] text-[40px] leading-[1.6] text-[#f3f0ff] md:text-[64px] md:leading-[100px]"
    >
      {words.map(({ word, practise: mark }, index) => (
        <span key={index}>
          {index > 0 ? " " : null}
          {mark ? <mark className="bg-transparent text-[#ffb020] underline">{word}</mark> : word}
        </span>
      ))}
    </p>
  );
}

function Status({
  screen,
  failed,
  seconds,
}: {
  screen: SessionScreen;
  failed: boolean;
  seconds: number;
}) {
  const { dict } = useI18n();
  const t = dict.quran;
  let content: ReactNode = null;

  if (screen === "recording") {
    content = (
      <span className="flex items-center gap-2.5">
        <span aria-hidden="true" className="size-3 rounded-full bg-[#ff5a5f]" />
        <span className="leading-6 font-bold">{t.recording.replace("{time}", clock(seconds))}</span>
        <Waveform />
      </span>
    );
  } else if (screen === "correct") {
    content = (
      <>
        <Stars />
        <span className="flex items-center gap-2 text-[#3ddc97]">
          <SparklesIcon className="size-6 text-[#f3f0ff]" />
          <span className="leading-6 font-medium">{t.correct}</span>
        </span>
      </>
    );
  } else if (screen === "incorrect") {
    content = <span className={`leading-6 font-medium ${WARNING}`}>{t.incorrect}</span>;
  } else if (screen === "record-again") {
    content = (
      <span className="flex items-center gap-2">
        <InfoIcon className="size-6 shrink-0" />
        <span className="leading-6 font-medium">{t.notClear}</span>
      </span>
    );
  } else if (screen === "not-sure") {
    content = (
      <>
        <span className={`rounded-full px-3.5 py-1.5 text-sm leading-5 font-bold ${GLASS}`}>
          {t.waitingTeacher}
        </span>
        <span className={`leading-6 font-medium ${MUTED}`}>{t.teacherWillListen}</span>
      </>
    );
  } else if (screen === "ayah" && failed) {
    content = (
      <span className="flex items-center gap-2">
        <InfoIcon className="size-6 shrink-0" />
        <span className="leading-6 font-medium">{t.sendFailed}</span>
      </span>
    );
  }

  return (
    <div role="status" className="flex flex-col items-center gap-6 text-center empty:hidden">
      {content}
    </div>
  );
}

const WAVE = [8, 14, 22, 12, 26, 18, 10, 20, 28, 14, 8, 16];

function Waveform() {
  return (
    <span aria-hidden="true" className="cw-wave flex h-7 items-center gap-[3px]">
      {WAVE.map((height, index) => (
        <span
          key={index}
          className="w-1 rounded-sm"
          style={{ height, background: QURAN, animationDelay: `${index * 80}ms` }}
        />
      ))}
    </span>
  );
}

/** Rewards/Star · Earned, three of them: decorative, the message says the ayah was right. */
function Stars() {
  return (
    <span aria-hidden="true" className="flex gap-2">
      {[0, 1, 2].map((star) => (
        <svg
          key={star}
          className="size-12 drop-shadow-[0_0_6px_rgb(255_197_61/0.55)]"
          viewBox="0 0 24 24"
        >
          <path
            d="M12 1c.6 5.6 4.4 9.4 11 11-6.6 1.6-10.4 5.4-11 11-.6-5.6-4.4-9.4-11-11 6.6-1.6 10.4-5.4 11-11z"
            fill="#ffc53d"
          />
        </svg>
      ))}
    </span>
  );
}

const ROUND = `grid size-[88px] shrink-0 place-items-center rounded-full md:size-28 ${FOCUS}`;

function Controls({
  screen,
  onRecord,
  onStop,
  onCancel,
  onNext,
}: {
  screen: SessionScreen;
  onRecord: () => void;
  onStop: () => void;
  onCancel: () => void;
  onNext: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.quran;

  switch (screen) {
    case "notice":
    case "ayah":
    case "incorrect":
    case "record-again": {
      const label = screen === "ayah" || screen === "notice" ? t.tapToRecord : t.recordAgain;
      return (
        <span className="flex items-center gap-3">
          <button
            type="button"
            onClick={onRecord}
            aria-label={label}
            className={ROUND}
            style={{ background: QURAN }}
          >
            <MicIcon className="size-12 text-[#120c2b]" />
          </button>
          <span aria-hidden="true" className="leading-6 font-bold">
            {label}
          </span>
        </span>
      );
    }
    case "recording":
      return (
        <>
          <span className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              aria-label={t.startAgain}
              className={`grid size-14 place-items-center rounded-full ${GLASS} ${FOCUS}`}
            >
              <RotateCcwIcon className="size-6" />
            </button>
            <span aria-hidden="true" className="leading-6 font-bold">
              {t.startAgain}
            </span>
          </span>
          <span className="flex items-center gap-3">
            <button
              type="button"
              onClick={onStop}
              aria-label={t.tapToStop}
              className={`${ROUND} border-4 border-white bg-[#ff5a5f]`}
            >
              <span className="size-[30px] rounded-md bg-white md:size-[37px]" />
            </button>
            <span aria-hidden="true" className="leading-6 font-bold">
              {t.tapToStop}
            </span>
          </span>
        </>
      );
    case "mic-off":
      return (
        <div
          className={`flex flex-wrap items-center justify-center gap-3 rounded-3xl px-4 py-2 ${GLASS}`}
        >
          <LockIcon className="size-6" />
          <p className="leading-6 font-bold">{t.micOff}</p>
          <button type="button" onClick={onRecord} className={buttonClasses("secondary")}>
            {t.recordAgain}
          </button>
        </div>
      );
    case "checking":
      return (
        <span className="flex items-center gap-3">
          <img src={moonImage} alt="" className="size-16 object-contain" />
          <LoaderCircleIcon className="size-8 animate-spin motion-reduce:animate-none" />
          <span className="text-xl leading-7 font-bold">{t.checking}</span>
        </span>
      );
    case "correct":
      return <NextIn onNext={onNext} />;
    case "not-sure":
      return (
        <button type="button" onClick={onNext} className={buttonClasses("primary")}>
          {t.nextAyah}
        </button>
      );
    case "ended":
      return (
        <Link to={`/${locale}/today`} className={buttonClasses("primary")}>
          {t.backToSpace}
        </Link>
      );
  }
}

/** 06: "Next ayah in 3…", then the next ayah on its own; the button goes there at once. */
function NextIn({ onNext }: { onNext: () => void }) {
  const { dict } = useI18n();
  const [left, setLeft] = useState(3);
  const next = useRef(onNext);
  next.current = onNext;

  useEffect(() => {
    if (left <= 0) {
      next.current();
      return;
    }
    const timer = window.setTimeout(() => setLeft(left - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);

  return (
    <>
      <span className={`leading-6 font-bold ${MUTED}`}>
        {dict.quran.nextIn.replace("{count}", String(Math.max(left, 1)))}
      </span>
      <button type="button" onClick={onNext} className={buttonClasses("primary")}>
        {dict.quran.nextAyah}
      </button>
    </>
  );
}

function Summary({ session }: { session: QuranSession }) {
  const { dict } = useI18n();
  const t = dict.quran;
  const { completed, needPractice, forTeacher } = sessionSummary(session);
  const tiles = [
    [completed, t.ayatCompleted],
    [needPractice, t.needPractice],
    [forTeacher, t.sentToTeacher],
  ] as const;

  return (
    <>
      <h1 className="text-2xl leading-8 font-bold">{t.greatWork}</h1>
      <ul className="flex flex-wrap justify-center gap-3">
        {tiles.map(([count, label]) => (
          <li
            key={label}
            className={`flex w-[160px] flex-col items-center gap-0.5 rounded-[20px] px-3 py-2.5 md:w-[220px] ${GLASS}`}
          >
            <span className="text-[40px] leading-12 font-extrabold">{count}</span>
            <span className={`text-sm leading-5 font-medium ${MUTED}`}>{label}</span>
          </li>
        ))}
      </ul>
      <Stars />
    </>
  );
}

/** 01: the AI notice, word for word (SECURITY-GATES, manual check C), over a dark scrim. */
function AiNotice({ onAccept }: { onAccept: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.quran;
  const titleId = useId();
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => button.current?.focus(), []);

  const arabic = (
    <p lang="ar" dir="rtl" className="text-start leading-7 font-medium">
      {AI_NOTICE.ar}
    </p>
  );
  const english = (
    <p lang="en" dir="ltr" className={`text-start text-sm leading-[22px] font-medium ${MUTED}`}>
      {AI_NOTICE.en}
    </p>
  );

  return (
    <div className="fixed inset-0 z-10 grid place-items-center bg-[rgb(5_3_19/0.8)] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex w-full max-w-[822px] flex-col gap-2.5 rounded-[28px] border border-[rgb(255_255_255/0.16)] bg-[#120c2b] px-7 py-5"
      >
        <h2
          id={titleId}
          className="flex items-center justify-center gap-2 text-xl leading-7 font-bold"
        >
          <InfoIcon className="size-6" />
          {t.noticeTitle}
        </h2>
        {locale === "ar" ? (
          <>
            {arabic}
            {english}
          </>
        ) : (
          <>
            {english}
            {arabic}
          </>
        )}
        <button
          ref={button}
          type="button"
          onClick={onAccept}
          className={`${buttonClasses("primary")} self-center`}
        >
          {t.understand}
        </button>
      </div>
    </div>
  );
}

// The licensor's official text (QML 1.0 §2.1(b), docs/SECURITY-GATES.md). It must not change.
const AI_NOTICE = {
  ar: "هذا المعلّم القرآني نموذج ذكاء اصطناعي قد يخطئ؛ فهو للإعانة فقط ولا يُعتمد عليه، وليس بديلاً عن معلّمٍ مُتقِنٍ مُجاز؛ لأنّ القرآن لا يُؤخذ إلا بالمشافهة.",
  en: "This Quranic Teacher is an artificial-intelligence model that may make mistakes. It is intended for assistance only and must not be relied upon. It is not a replacement for a proficient, authorized teacher, because the Quran is only received through oral transmission (mushafahah).",
} as const;
