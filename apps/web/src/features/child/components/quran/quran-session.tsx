import { Button } from "@tibyan/ui";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import blueUrl from "@/assets/dashboard/planet-blue.webp";
import {
  ClockIcon,
  InfoIcon,
  LoaderCircleIcon,
  MicIcon,
  PauseIcon,
  PlayIcon,
  StopIcon,
} from "@/shared/components/dashboard-icons";
import { mutedChoice, setMutedChoice } from "@/shared/utils/saved-accounts";
import { VolumeIcon, VolumeOffIcon } from "@/shared/components/sign-in-icons";
import { PET_SHIP_ART, type Pet } from "@/features/child/utils/pet-choice";
import type { Gender } from "@/shared/api/children-api";
import {
  type Ayah,
  type QuranSession,
  type Recitation,
  type RecitationLevel,
  countAttempt,
  getCurrentQuranSession,
  uploadRecitation,
} from "@/shared/api/quran-api";
import {
  type SessionScreen,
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
} from "@/features/child/utils/session-state";
import {
  linesFor,
  GHUNNA,
  QALQALA,
  tryAgainLines,
  usePetVoice,
  welcomeLines,
  wordLine,
  voiceVersion,
} from "@/features/child/utils/pet-voice";
import { useRecorder } from "@/shared/hooks/use-recorder";
import type { Closed, PlanetTime as TimeToday } from "@/features/child/api/planet-time-api";
import { RotatePrompt } from "@/features/child/components/lesson/rotate-prompt";
import { SpaceBackground } from "@/shared/components/space-background";
import { HouseGlyph } from "@/features/child/components/lesson/story-icons";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiError } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { LeaveDialog } from "@/features/child/components/lesson/manners-planet";
import { LessonEnd } from "@/features/child/components/lesson/planet-task";
import { useStepDone, useTimeLeft } from "@/features/child/components/lesson/planet-time";
import { AiNotice } from "@/features/child/components/ai-notice";
import {
  ChildLessonBubble,
  ChildLessonStatus,
} from "@/features/child/components/child-lesson-bubble";
import { useChildLesson } from "@/features/child/hooks/use-child-lesson";
import { type Playback, AyahText, AyahStars, AyahControl } from "./ayah-parts";
import { PetMessage } from "./pet-message";

// C-area Quran session (FE-01, FE-15, BE-02): Figma "Child World · 6–8", section 12, "Quran
// planet", in the same cockpit as the Manners planet (section 13). The window shows the ayah, the
// console holds Home and the two Ayah controls (Listen, Record), and the pet in its ship says what
// is going on in its bubble. The child recites a surah of the prototype ayah by ayah, for as
// long as the family's plan gives on this planet today; each recording is checked by an AI model that may make mistakes, and the AI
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

export type QuranData =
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
      /** Today's time on this planet, by the plan. */
      time: TimeToday | undefined;
    }
  | { error: ApiError }
  /** Today's minutes on this planet are used up. */
  | { timeUp: Closed; childId: string; pet: Pet }
  /** Every lesson of the plan is done. */
  | { planDone: true; childId: string; pet: Pet };

export const PLAN_DONE = "plan_done";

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

export function Session({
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
  const secondsLeft = useTimeLeft(state.screen === "ended");
  const lastMinute = typeof secondsLeft === "number" && secondsLeft > 0 && secondsLeft <= 60;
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

  // Today's time is up: the ayah under way was the last one
  const stepDone = useStepDone();
  const openedAyah = useRef(state.ayah);
  useEffect(() => {
    if (openedAyah.current === state.ayah) return;
    openedAyah.current = state.ayah;
    stepDone();
  }, [state.ayah, stepDone]);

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
          // The time is over, or the session ended in another tab.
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

  const recorder = useRecorder((recording) => {
    if (recording) void send(recording);
  });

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
  const noTeacher = state.session.teacherReview === false;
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
    say(linesFor(screen, { failed, lastTry, haraka, endedAs, noTeacher, madd }));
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
    noTeacher,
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
    if (secondsLeft !== 0 || state.screen === "ended" || state.screen === "checking") return;
    cancel();
    dispatch({ type: "ended" });
  }, [secondsLeft, state.screen, cancel]);

  // "1 minute left", said once when it shows, after the welcome of a session reopened that late.
  const reminding = !welcoming && lastMinute && REMINDED.includes(state.screen);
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

          <div className="qp-top" inert={showNotice || undefined}>
            {/* A plan without a limit has no clock */}
            {typeof secondsLeft === "number" && (
              <p className={lastMinute ? "qp-timer is-warn" : "qp-timer"}>
                <ClockIcon className="qp-timer-glyph" />
                <span className="sr-only">{t.timeLeft} </span>
                {clock(secondsLeft)}
              </p>
            )}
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
          <img src={blueUrl} alt="" width={36} height={36} />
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
              noTeacher,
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
