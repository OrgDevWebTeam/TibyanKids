import { type AiFinding } from "@tibyan/contracts/ai";
import { Button, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useCallback, useEffect, useId, useReducer, useRef, useState } from "react";
import { redirect, useLoaderData, type LoaderFunctionArgs } from "react-router";
import violetUrl from "@/assets/dashboard/planet-violet.webp";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import {
  ClockIcon,
  HeadphonesIcon,
  InfoIcon,
  LoaderCircleIcon,
  MicIcon,
  PauseIcon,
  PlayIcon,
  SparklesIcon,
  StopIcon,
  Volume2Icon,
} from "@/features/dashboard/dashboard-icons";
import { mutedChoice, setMutedChoice } from "@/features/auth/saved-accounts";
import { VolumeIcon, VolumeOffIcon } from "@/features/auth/icons";
import { PET_SHIP_ART, type Pet, chosenPet } from "@/features/pet/pet-choice";
import { type Gender, getChildDetails } from "@/features/children/children-api";
import {
  type Ayah,
  type QuranSession,
  type Recitation,
  type RecitationLevel,
  countAttempt,
  getCurrentQuranSession,
  getNameClip,
  getReferenceAudio,
  listAyat,
  recitationLevel,
  startQuranSession,
  uploadRecitation,
} from "@/features/quran/quran-api";
import { chosenSurah } from "@/features/quran/quran-choice";
import {
  type SessionScreen,
  ayahWords,
  CAN_GO_ON,
  clock,
  HARAKA,
  MADD,
  lastTryNext,
  noticeSeen,
  practisedWords,
  rememberNotice,
  sessionReducer,
  sessionScore,
  startSession,
  wordAt,
} from "@/features/quran/session-state";
import {
  type LineContext,
  type VoiceVersion,
  bubbleParts,
  lineText,
  linesFor,
  GHUNNA,
  QALQALA,
  tryAgainLines,
  usePetVoice,
  welcomeLines,
  wordLine,
  voiceVersion,
} from "@/features/quran/pet-voice";
import { useRecorder } from "@/features/quran/use-recorder";
import "@/features/story/child-world.css";
import { RotatePrompt } from "@/features/story/rotate-prompt";
import { SpaceBackground } from "@/features/story/space-background";
import { HouseGlyph } from "@/features/story/story-icons";
import { formatNumber } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiError } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
// The cockpit's styles (mp-*) come with the Manners planet.
import { Celebration, LeaveDialog } from "./lesson/manners-planet";
import { LessonEnd } from "./lesson/planet-task";
import { ChildLessonBubble, ChildLessonStatus } from "./child-lesson-bubble";
import { useChildLesson } from "./use-child-lesson";
import "./quran-planet.css";

// C-area Quran session (FE-01, FE-15, BE-02): Figma "Child World · 6–8", section 12, "Quran
// planet", in the same cockpit as the Manners planet (section 13). The window shows the ayah, the
// console holds Home and the two Ayah controls (Listen, Record), and the pet in its ship says what
// is going on in its bubble. The child recites a surah of the prototype ayah by ayah, for 10
// minutes at most; each recording is checked by an AI model that may make mistakes, and the AI
// notice comes before the first one. The screens and their order are in session-state.ts.
// "Listen to the Ayah" plays the reference recitation (Sheikh Al-Husary, credited under the ayah)
// when the API serves it; without it Listen is off and the ayah opens on "Your turn". Each ayah's
// recitation plays by itself once the pet has said "First, listen to the ayah". While it plays, the
// word being said lights up. When the checker finds words to practise, the pet names each by its
// place ("The second word needs practice.") and that word of the recitation plays once, and again
// each time the child taps it; before the last try, the pet says it is the last. The pet speaks
// (pet-voice.ts): it welcomes the child, reads the AI notice, and says on each screen what to tap
// next, in English or in Arabic to a boy or a girl; its bubble shows the same words, and Listen and
// Record wait while it speaks (muting it ends that). The design's "Send to teacher
// for review" was dropped (only the checker sends an ayah to the teacher).

type QuranData =
  | {
      childId: string;
      childName: string;
      /** For the Arabic the pet speaks: to a boy or to a girl. */
      gender?: Gender;
      pet: Pet;
      /** How strict the checker is, from the child's Quran level. */
      level: RecitationLevel;
      session: QuranSession;
      ayat: Ayah[];
      /** Each ayah's reference recitation, by its number: null when the API serves none. */
      audio: Record<number, Recitation | null>;
      /** The pet's welcome with the child's name, in the page's language; null without one. */
      nameClip: Blob | null;
    }
  | { error: ApiError }
  /** The API's reason there is no lesson now: today's is done, or the whole plan. */
  | { noLesson: NoLesson; childId: string; pet: Pet };

const NO_LESSON = ["lesson_done", "plan_done"] as const;
type NoLesson = (typeof NO_LESSON)[number];
const isNoLesson = (code: string | undefined): code is NoLesson =>
  NO_LESSON.includes(code as NoLesson);

export async function loader({ params }: LoaderFunctionArgs): Promise<QuranData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);
  const today = `/${params.locale}/today`;

  const surah = chosenSurah();
  let started = surah ? await startQuranSession(session.token, child.id, surah) : undefined;
  // No surah chosen in this tab (a reload), or a session of another surah is still running:
  // the running one goes on.
  if (
    !started ||
    (!started.ok && started.error.kind === "conflict" && !isNoLesson(started.error.code))
  ) {
    const current = await getCurrentQuranSession(session.token, child.id);
    if (!current.ok) return { error: current.error };
    if (!current.data) return redirect(today);
    started = { ok: true, data: current.data };
  }
  // Today's lesson is done, or the whole plan: no other lesson until tomorrow, or the teacher
  if (!started.ok && isNoLesson(started.error.code)) {
    return { noLesson: started.error.code, childId: child.id, pet: chosenPet(child.id) ?? "cat" };
  }
  if (!started.ok) return { error: started.error };

  // GET /children/:id, not the family's list: a child signed in with a QR may read only their own.
  const [all, details, nameClip] = await Promise.all([
    listAyat(session.token),
    getChildDetails(session.token, child.id),
    getNameClip(session.token, child.id, params.locale === "ar" ? "ar" : "en"),
  ]);
  if (!all.ok) return { error: all.error };
  // The checker's level comes from the child's Quran level: never a guess, so no child, no session.
  if (!details.ok) return { error: details.error };
  const quranLevel = details.data.quranLevel;
  // The session's ayat only: the content admin's plan may be part of the surah
  const { surah: planned, firstAyah = 1, lastAyah = Infinity } = started.data;
  const ayat = all.data.filter(
    ({ surah, ayah }) => surah === planned && ayah >= firstAyah && ayah <= lastAyah,
  );
  // Without its recitation an ayah is still recited: a failed answer only turns Listen off.
  const audio = await Promise.all(
    ayat.map(async ({ surah: number, ayah }) => {
      const found = await getReferenceAudio(session.token, number, ayah);
      return [ayah, found.ok ? found.data : null] as const;
    }),
  );
  return {
    childId: child.id,
    childName: child.displayName,
    ...(details.data.gender ? { gender: details.data.gender } : {}),
    pet: chosenPet(child.id) ?? "cat",
    level: recitationLevel(quranLevel),
    session: started.data,
    ayat,
    audio: Object.fromEntries(audio),
    nameClip,
  };
}

export function Component() {
  const data = useLoaderData<QuranData>();
  const { dict } = useI18n();

  return (
    <div className="child-world" data-theme="dark">
      <PageTitle title={dict.quran.planet} />
      {"noLesson" in data ? (
        <Celebration
          childId={data.childId}
          pet={data.pet}
          planet="quran"
          title={data.noLesson === "plan_done" ? dict.quran.planDone : dict.quran.lessonDone}
          summary={
            data.noLesson === "plan_done" ? dict.quran.planDoneBody : dict.quran.lessonDoneBody
          }
        />
      ) : "error" in data ? (
        <>
          <SpaceBackground />
          <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 px-4 py-8">
            <LoadFailed />
          </main>
        </>
      ) : (
        <Session key={data.session.id} {...data} />
      )}
    </div>
  );
}

/** The screens on which "1 minute left" takes the pet's bubble (state 10). */
const REMINDED: SessionScreen[] = ["listen-first", "ayah"];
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

type Playback = "idle" | "loading" | "playing" | "paused";

function Session({
  childId,
  childName,
  gender,
  pet,
  level,
  session: first,
  ayat,
  audio,
  nameClip,
}: Extract<QuranData, { session: QuranSession }>) {
  const { dict, locale } = useI18n();
  const t = dict.quran;
  const hasAudio = ayat.some(({ ayah }) => Boolean(audio[ayah]));
  const [state, dispatch] = useReducer(
    sessionReducer,
    { first, seen: noticeSeen(childId) },
    ({ first, seen }) => startSession(first, seen, hasAudio),
  );
  const [aboutOpen, setAboutOpen] = useState(false);
  const [playback, setPlayback] = useState<Playback>("idle");
  /** The word being said while the recitation plays (from 0), or -1. */
  const [lit, setLit] = useState(-1);
  const player = useRef<HTMLAudioElement>(null);
  /** Where one word's playing stops, in milliseconds; null while the whole ayah plays. */
  const wordEnd = useRef<number | null>(null);
  /** What follows one word's playing: the pet's next line. */
  const afterWord = useRef<(() => void) | null>(null);
  const leave = useRef<HTMLDialogElement>(null);
  const secondsLeft = useCountdown(state.session, state.screen === "ended");
  const sending = useRef(false);
  const version = voiceVersion(locale, gender);
  const [muted, setMuted] = useState(mutedChoice);
  const reminder = useChildLesson();
  const { say, hush, speaking } = usePetVoice(
    version,
    muted,
    nameClip ? { "welcome-name": nameClip } : {},
  );
  /** The pet welcomes the child first, unless the session is already over. */
  const [welcoming, setWelcoming] = useState(state.screen !== "ended");
  /** The browser blocked the recitation playing by itself: the child taps Listen instead. */
  const [tapToListen, setTapToListen] = useState(false);
  /** The screen, for what runs after the pet's lines: it may have changed since they started. */
  const screenNow = useRef(state.screen);
  screenNow.current = state.screen;

  const ayah = ayat.find((item) => item.ayah === state.ayah);
  const surahName = ayah ? (locale === "ar" ? ayah.surahNameAr : ayah.surahNameEn) : "";
  const recitation = audio[state.ayah] ?? null;
  const source = recitation?.url ?? null;
  const showNotice = state.screen === "notice" || aboutOpen;

  const send = useCallback(
    async (recording: Blob) => {
      const token = getSession();
      if (token.status !== "signed-in" || sending.current) return;
      sending.current = true;
      dispatch({ type: "record-stopped" });
      const checked = await uploadRecitation(token.token, childId, {
        audio: recording,
        clientAttemptId: crypto.randomUUID(),
        surah: state.session.surah,
        ayah: state.ayah,
        level,
        // An unclear recording counts as a try in the session
        sessionId: state.session.id,
      });
      if (!checked.ok) {
        dispatch({ type: "failed" });
      } else if (checked.data.kind === "record-again") {
        const { session, xp } = checked.data;
        dispatch({ type: "record-again", session, xp });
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
            ...counted.data,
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
    [childId, level, state.session.id, state.session.surah, state.ayah],
  );

  const recorder = useRecorder((recording) => void send(recording));

  const stopListening = useCallback(() => {
    player.current?.pause();
    if (player.current) player.current.currentTime = 0;
    wordEnd.current = null;
    afterWord.current = null;
    setLit(-1);
    setPlayback("idle");
  }, []);

  // While the recitation plays: light the word being said, and stop at the end of a single word.
  useEffect(() => {
    const element = player.current;
    if (playback !== "playing" || !element || !recitation) return;
    let frame = 0;
    const tick = () => {
      const ms = element.currentTime * 1000;
      if (wordEnd.current !== null && ms >= wordEnd.current) {
        const next = afterWord.current;
        stopListening();
        next?.();
        return;
      }
      setLit(wordAt(recitation.words, ms));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playback, recitation, stopListening]);

  /** Plays one word of the recitation (from 0), the word to practise; then `next`. */
  const playWord = useCallback(
    async (index: number, next?: () => void) => {
      const element = player.current;
      const word = recitation?.words[index];
      hush();
      if (!element || !word) {
        next?.();
        return;
      }
      stopListening();
      setPlayback("loading");
      try {
        await seek(element, word.startMs / 1000);
        wordEnd.current = word.endMs;
        afterWord.current = next ?? null;
        await element.play();
        setPlayback("playing");
      } catch {
        // The file could not play: the word stays marked in yellow.
        stopListening();
        next?.();
      }
    },
    [recitation, stopListening, hush],
  );

  /**
   * Plays the whole ayah, from the start unless it was paused in the middle. A file that cannot
   * play lets the child recite without it; a recitation the browser would not start by itself
   * (`auto`, no tap on this page yet) waits for a tap on Listen.
   */
  const playAyah = useCallback((auto: boolean) => {
    // The player is there only when the ayah has a recitation.
    const element = player.current;
    if (!element) {
      if (auto) dispatch({ type: "listened" });
      return;
    }
    if (wordEnd.current !== null) {
      wordEnd.current = null;
      element.currentTime = 0;
    }
    setPlayback("loading");
    element.play().then(
      () => setPlayback("playing"),
      (error: unknown) => {
        setPlayback("idle");
        if (auto && error instanceof DOMException && error.name === "NotAllowedError") {
          setTapToListen(true);
        } else {
          dispatch({ type: "listened" });
        }
      },
    );
  }, []);

  /** After the pet's line on "First, listen to the ayah": the recitation plays by itself. */
  const listenByItself = useCallback(() => {
    if (screenNow.current !== "listen-first" || player.current?.paused === false) return;
    playAyah(true);
  }, [playAyah]);

  // The welcome, once.
  const welcome = welcomeLines(first.surah, nameClip !== null);
  useEffect(() => {
    if (welcoming) say(welcome, () => setWelcoming(false));
    // Only when the page opens: a later change of `say` must not welcome again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Names each word to practise and plays it from the recitation, then says `after`. */
  const sayWords = useCallback(
    (words: number[], after: string[]) => {
      const [word, ...rest] = words;
      if (word === undefined) {
        say(after);
        return;
      }
      say([wordLine(word)], () => void playWord(word, () => sayWords(rest, after)));
    },
    [say, playWord],
  );

  // What the pet says when a screen opens.
  const { screen, findings, failed } = state;
  const lastTry = lastTryNext(state.session, state.ayah);
  const qalqala = findings.some((finding) => finding.code === QALQALA);
  const haraka = findings.some((finding) => finding.code === HARAKA);
  const ghunna = findings.some((finding) => finding.code === GHUNNA);
  const madd = screen === "correct" && findings.some((finding) => finding.code === MADD);
  const { endedAs } = state;
  useEffect(() => {
    if (welcoming) return;
    if (screen === "incorrect") {
      const words = practisedWords(findings);
      say(["almost-there"], () =>
        sayWords(words, tryAgainLines(lastTry, { qalqala, haraka, ghunna })),
      );
      return;
    }
    const suspected = practisedWords(findings);
    if (screen === "read-again" && suspected.length > 0) {
      // "I'm not sure about the coloured words", each one from the recitation, then read it again.
      const [named = "read-again-word", ...rest] = linesFor(screen, {
        failed,
        lastTry,
        words: suspected,
      });
      say([named], () => sayWords(suspected, rest.slice(suspected.length)));
      return;
    }
    if (screen === "listen-first") {
      say(linesFor(screen, { failed, tapToListen }), tapToListen ? undefined : listenByItself);
      return;
    }
    say(linesFor(screen, { failed, lastTry, haraka, endedAs, madd }));
  }, [
    welcoming,
    screen,
    failed,
    findings,
    lastTry,
    qalqala,
    haraka,
    ghunna,
    madd,
    endedAs,
    tapToListen,
    say,
    sayWords,
    listenByItself,
  ]);

  /** The child acts: the pet stops talking, and a welcome cut short is over. */
  function quiet() {
    hush();
    setWelcoming(false);
  }

  function toggleMuted() {
    const next = !muted;
    if (next) quiet();
    setMuted(next);
    setMutedChoice(next);
    // Muting cut the pet's "First, listen to the ayah": the recitation still plays by itself.
    if (next && !tapToListen) listenByItself();
  }

  function listen() {
    quiet();
    const element = player.current;
    if (!element || !source) return;
    if (playback === "playing" || playback === "loading") {
      element.pause();
      setPlayback("paused");
      return;
    }
    playAyah(false);
  }

  async function record() {
    // Nothing but the child on the recording.
    quiet();
    stopListening();
    const started = await recorder.start();
    dispatch({ type: started === "recording" ? "record-started" : "mic-denied" });
  }

  async function stop() {
    const recording = await recorder.stop();
    if (recording) void send(recording);
    else dispatch({ type: "record-cancelled" });
  }

  // The time is over: the recording in progress is dropped, and the celebration shows.
  const { cancel } = recorder;
  useEffect(() => {
    if (secondsLeft > 0 || state.screen === "ended" || state.screen === "checking") return;
    cancel();
    dispatch({ type: "ended" });
  }, [secondsLeft, state.screen, cancel]);

  // "1 minute left", said once when it shows, after the welcome of a session reopened that late.
  const reminding =
    !welcoming && secondsLeft > 0 && secondsLeft <= 60 && REMINDED.includes(state.screen);
  // It cuts "First, listen to the ayah", so the recitation plays after it.
  useEffect(() => {
    if (reminding) say(["one-minute"], listenByItself);
  }, [reminding, say, listenByItself]);

  function acceptNotice() {
    rememberNotice(childId);
    setAboutOpen(false);
    dispatch({ type: "notice-accepted" });
  }

  if (state.screen === "ended") {
    const score = sessionScore(state.session);
    return (
      <LessonEnd
        summary={
          score &&
          t.summary
            .replace("{right}", formatNumber(locale, score.right))
            .replace("{total}", formatNumber(locale, score.total))
        }
        childId={childId}
        pet={pet}
        planet="quran"
        xp={state.xp}
      />
    );
  }

  const warn = secondsLeft > 0 && secondsLeft <= 60;
  const recording = state.screen === "recording";
  const listening = playback === "playing" || playback === "loading";
  // A lesson about to start takes the pet's bubble as "1 minute left" does, so never over what the
  // checker said, and it waits for the recitation and the pet's voice to end.
  const lessonSaid =
    reminder?.speaking && REMINDED.includes(state.screen) && !listening && !speaking;
  const answered = CAN_GO_ON.includes(state.screen);

  return (
    <>
      <main className="mp-cockpit qp-cockpit">
        <span aria-hidden="true" className="mp-side mp-side-start" />
        <span aria-hidden="true" className="mp-side mp-side-end" />

        <div className="mp-window">
          <SpaceBackground />
          <span aria-hidden="true" className="mp-streak mp-streak-1" />
          <span aria-hidden="true" className="mp-streak mp-streak-2" />
          <span aria-hidden="true" className="mp-streak mp-streak-3" />

          <div className="qp-top" inert={showNotice || undefined}>
            <p className={warn ? "qp-timer is-warn" : "qp-timer"}>
              <ClockIcon className="qp-timer-glyph" />
              <span className="sr-only">{t.timeLeft} </span>
              {clock(secondsLeft)}
            </p>
            {/* The AI notice stays reachable after the first recording (gate 14). */}
            <button
              type="button"
              className="qp-info"
              onClick={() => setAboutOpen(true)}
              aria-label={t.aboutChecker}
            >
              <InfoIcon className="qp-timer-glyph" />
            </button>
            <button
              type="button"
              className="qp-info"
              aria-pressed={muted}
              aria-label={muted ? t.unmute : t.mute}
              onClick={toggleMuted}
            >
              {muted ? (
                <VolumeOffIcon className="qp-timer-glyph" />
              ) : (
                <VolumeIcon className="qp-timer-glyph" />
              )}
            </button>
          </div>

          <div className={showNotice ? "qp-content invisible" : "qp-content"}>
            <div className="qp-ayah-card">
              <h1 className="sr-only">{t.plate.replace("{surah}", surahName)}</h1>
              <AyahText
                text={ayah?.text ?? ""}
                practise={
                  state.screen === "incorrect" ||
                  state.screen === "read-again" ||
                  state.screen === "correct"
                    ? state.findings
                    : []
                }
                lit={listening ? lit : -1}
                onPractise={source ? (index) => void playWord(index) : undefined}
              />
              {source && <p className="qp-credit">{t.reciterCredit}</p>}
            </div>
            {state.screen === "correct" && <AyahStars xp={state.ayahXp} />}
            {answered && (
              <div className="qp-after">
                <Button
                  onClick={() => {
                    // A new ayah starts from silence, and the child has tapped, so its
                    // recitation can play by itself again.
                    stopListening();
                    setTapToListen(false);
                    dispatch({ type: "next" });
                  }}
                >
                  {t.nextAyah}
                </Button>
              </div>
            )}
          </div>
          {showNotice && (
            <AiNotice
              onAccept={state.screen === "notice" ? acceptNotice : () => setAboutOpen(false)}
            />
          )}
        </div>

        <p className="mp-plate qp-plate">
          <img src={violetUrl} alt="" width={36} height={36} />
          <bdi>{t.plate.replace("{surah}", surahName)}</bdi>
        </p>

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

        <img className="mp-pet" src={PET_SHIP_ART[pet].quiet} alt="" width={256} height={256} />
        <ChildLessonStatus reminder={reminder} />
        {lessonSaid && <ChildLessonBubble reminder={reminder} className="cw-lesson-cockpit" />}
        <div
          role="status"
          className={`qp-say${lessonSaid ? "invisible" : ""}${showNotice ? "is-noted" : ""}`}
        >
          <PetMessage
            version={version}
            welcome={welcoming ? welcome : undefined}
            name={childName}
            screen={state.screen}
            context={{
              failed: state.failed,
              tapToListen,
              words: practisedWords(state.findings),
              lastTry,
              qalqala,
              haraka,
              ghunna,
              madd,
              endedAs,
            }}
            listening={listening}
            reminder={reminding}
            seconds={recorder.seconds}
          />
        </div>

        {source && (
          // The recitation's words are the Ayah card's: they are on screen while it plays.
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <audio
            key={state.ayah}
            ref={player}
            src={source}
            preload="none"
            onEnded={() => {
              stopListening();
              dispatch({ type: "listened" });
            }}
            onError={() => {
              stopListening();
              dispatch({ type: "listened" });
            }}
          />
        )}

        <LeaveDialog dialogRef={leave} pet={pet} childName={childName} title={t.leaveTitle} />
      </main>
      {/* The cockpit is drawn for a phone held sideways, as the map is. */}
      <RotatePrompt />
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

/**
 * Moves the recitation to `seconds`. A file that is not loaded yet (preload="none") is loaded
 * first, because some browsers ignore a move before they know the file's length.
 */
function seek(element: HTMLAudioElement, seconds: number): Promise<void> {
  if (element.readyState >= HTMLMediaElement.HAVE_METADATA) {
    element.currentTime = seconds;
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    element.addEventListener(
      "loadedmetadata",
      () => {
        element.currentTime = seconds;
        resolve();
      },
      { once: true },
    );
    element.addEventListener("error", () => reject(new Error("The recitation did not load")), {
      once: true,
    });
    element.load();
  });
}

type AyahTextProps = {
  text: string;
  practise: AiFinding[];
  /** The word being said in the recitation (from 0), or -1 while it does not play. */
  lit: number;
  /** Plays a word to practise; without it the word is only marked. */
  onPractise?: (index: number) => void;
};

function AyahText({ text, practise, lit, onPractise }: AyahTextProps) {
  const { dict } = useI18n();
  const words = ayahWords(text, practise);
  return (
    // The text the API serves (docs/data), never typed here. Amiri Quran is the design's font;
    // it is not in the app, so the browser's Arabic font shows until it is added.
    <p lang="ar" dir="rtl" className={lit >= 0 ? "qp-ayah is-playing" : "qp-ayah"}>
      {words.map(({ word, practise: mark }, index) => (
        <span key={index}>
          {index > 0 ? " " : null}
          {mark && onPractise ? (
            <button
              type="button"
              className={["qp-practise", index === lit ? "is-lit" : ""].filter(Boolean).join(" ")}
              aria-label={dict.quran.hearWord.replace("{word}", word)}
              onClick={() => onPractise(index)}
            >
              {word}
            </button>
          ) : mark ? (
            <mark className="qp-practise">{word}</mark>
          ) : (
            <span className={index === lit ? "qp-word is-lit" : "qp-word"}>{word}</span>
          )}
        </span>
      ))}
    </p>
  );
}

/** 6: three stars over the Ayah card, and the XP when the ayah gave some (the first time only). */
function AyahStars({ xp }: { xp: number }) {
  const { dict } = useI18n();
  return (
    <p className="qp-stars">
      {[0, 1, 2].map((star) => (
        <svg key={star} aria-hidden="true" viewBox="0 0 36 36" className="qp-star">
          <path d="M18 1c1.2 0 2 .9 2.300 2.300 1.500 7.700 3.700 10.600 12.400 12.400C34.100 16 35 16.800 35 18s-.9 2-2.300 2.300c-8.700 1.800-10.900 4.700-12.400 12.400C20 34.100 19.200 35 18 35s-2-.9-2.300-2.300C14.200 25 12 22.100 3.300 20.300 1.900 20 1 19.200 1 18s.9-2 2.300-2.300C12 13.900 14.200 11 15.700 3.300 16 1.900 16.800 1 18 1z" />
        </svg>
      ))}
      {xp > 0 && <span dir="ltr">{dict.quran.ayahXp.replace("{xp}", String(xp))}</span>}
    </p>
  );
}

type AyahControlProps = {
  caption: string;
  icon: ReactNode;
  /** Playing, or recording: the button sits flat in violet/700. */
  active: boolean;
  pressed?: boolean;
  disabled: boolean;
  onClick: () => void;
};

/** CW/Ayah control: a round violet button with its grey caption under it, in the console. */
function AyahControl({ caption, icon, active, pressed, disabled, onClick }: AyahControlProps) {
  return (
    <button
      type="button"
      className={active ? "qp-control is-active" : "qp-control"}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      <span aria-hidden="true" className="qp-control-button">
        {icon}
      </span>
      <span className="qp-control-caption">{caption}</span>
    </button>
  );
}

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
function PetMessage({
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

function Waveform() {
  return (
    <span aria-hidden="true" className="qp-wave cw-wave">
      {WAVE.map((height, index) => (
        <span key={index} style={{ height, animationDelay: `${index * 80}ms` }} />
      ))}
    </span>
  );
}

/** 1: the AI notice, word for word, in the page's language: a card in the cockpit's window. */
function AiNotice({ onAccept }: { onAccept: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.quran;
  const titleId = useId();
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => button.current?.focus(), []);

  return (
    <div className="qp-note">
      <div role="dialog" aria-labelledby={titleId} className="qp-note-card">
        <h2
          id={titleId}
          className="flex items-center justify-center gap-2 text-xl leading-7 font-bold"
        >
          <InfoIcon className="size-6" />
          {t.noticeTitle}
        </h2>
        <p className="qp-note-text">{AI_NOTICE[locale]}</p>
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
