import { AlertBanner, Button, EmptyState, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link, type LoaderFunctionArgs, redirect, useLoaderData } from "react-router";
import yellowUrl from "@/assets/child/planet-yellow.webp";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import {
  type StepResult,
  answerArabic,
  completeLetter,
  getArabicProgress,
  listLetters,
  listMeanings,
} from "@/features/arabic/arabic-api";
import {
  type ArabicLesson,
  type LessonStep,
  buildLesson,
  keepLesson,
  savedLesson,
} from "@/features/arabic/arabic-lesson";
import { TraceLetter } from "@/features/arabic/trace-letter";
import { getChildDetails } from "@/features/children/children-api";
import { PET_SHIP_ART, type Pet, chosenPet } from "@/features/pet/pet-choice";
import "@/features/story/child-world.css";
import { localDay, takeDailyGreeting } from "@/features/story/manners-planet-state";
import { RotatePrompt } from "@/features/story/rotate-prompt";
import { SpaceBackground } from "@/features/story/space-background";
import { HouseGlyph } from "@/features/story/story-icons";
import { formatNumber } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiError, type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { type AnswerMark, AnswerTiles } from "./arabic/answer-tiles";
import { AudioButton } from "./arabic/audio-button";
import { ChildLessonBubble, ChildLessonStatus } from "./child-lesson-bubble";
import { Celebration, LeaveDialog, MissionProgress, ResumeCard } from "./lesson/manners-planet";
import "./arabic-planet.css";
import { useChildLesson } from "./use-child-lesson";

// FE-07: the Arabic planet (Figma "Child World · 6–8", section "7· Arabic planet"), in the cockpit of
// the Manners planet: a letter's questions, tracing the letter, then "Word meaning". The steps are
// what the API has: the questions and every sound show once it sends them. A lesson under way is
// kept on this device ("Welcome back").

type ArabicData =
  | {
      childId: string;
      childName: string;
      girl: boolean;
      pet: Pet;
      lesson: ArabicLesson;
    }
  | { error: ApiError };

export async function loader({ params }: LoaderFunctionArgs): Promise<ArabicData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);

  const [letters, meanings, progress, details] = await Promise.all([
    listLetters(session.token, child.id),
    listMeanings(session.token, child.id),
    getArabicProgress(session.token, child.id),
    getChildDetails(session.token, child.id),
  ]);
  if (!letters.ok) return { error: letters.error };
  if (!meanings.ok) return { error: meanings.error };
  if (!progress.ok) return { error: progress.error };
  return {
    childId: child.id,
    childName: child.displayName,
    girl: details.ok && details.data.gender === "female",
    pet: chosenPet(child.id) ?? "cat",
    lesson: buildLesson(letters.data, meanings.data, progress.data, savedLesson(child.id)),
  };
}

export function Component() {
  const data = useLoaderData<ArabicData>();
  const { dict, locale } = useI18n();
  const t = dict.arabicPlanet;

  if (!("error" in data) && data.lesson.steps.length > 0) {
    return (
      <div className="child-world" data-theme="dark">
        <PageTitle title={t.title} />
        <ArabicPlanet {...data} />
        <RotatePrompt />
      </div>
    );
  }

  let body = <EmptyState title={t.emptyTitle} description={t.emptyBody} />;
  if ("error" in data) {
    body =
      data.error.kind === "forbidden" ? (
        <EmptyState title={dict.today.noConsentTitle} description={dict.today.noConsentBody} />
      ) : (
        <LoadFailed />
      );
  }
  return (
    <div className="child-world" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={t.title} />
      <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 px-4 py-8">
        {body}
        <Link to={`/${locale}/today`} className={`${buttonClasses("ghost")} self-center`}>
          {dict.story.backToSpace}
        </Link>
      </main>
    </div>
  );
}

/** The pet says hi for 3s, docks in the console (700ms), and the step opens 0.8s after that. */
const DOCK_MS = 3000;
const OPEN_MS = 3800;
/** "Selected (0.6 s)", from the design's note. */
const SELECTED_MS = 600;
/** How long the pet praises before the next step. */
const PRAISE_MS = 1400;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type PlanetProps = Exclude<ArabicData, { error: ApiError }>;

function ArabicPlanet({ childId, childName, girl, pet, lesson }: PlanetProps) {
  const { dict, locale } = useI18n();
  const t = dict.arabicPlanet;
  const m = dict.story.manners;
  // Arabic speaks to a girl or a boy.
  const words = girl ? { ...t, ...t.girl } : t;
  const name = (text: string) => text.replace("{name}", childName);

  const [index, setIndex] = useState(lesson.step);
  const [opening, setOpening] = useState<"welcome-back" | "greeting" | "steps">(() => {
    if (lesson.step > 0) return "welcome-back";
    return takeDailyGreeting(`${childId}:arabic`, localDay(new Date())) ? "greeting" : "steps";
  });
  const [docked, setDocked] = useState(opening !== "greeting");
  const [firstOpening] = useState(opening);
  const [xp, setXp] = useState(lesson.xp);
  const [answer, setAnswer] = useState<{ id: string; mark: AnswerMark }>();
  const [traced, setTraced] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The step not saved yet and its id: sent again after a failure, it is still one step. */
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const alive = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const leave = useRef<HTMLDialogElement>(null);
  const greetingId = useId();
  const questionId = useId();
  const reminder = useChildLesson();

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (opening !== "greeting") return;
    const dock = setTimeout(() => setDocked(true), DOCK_MS);
    const open = setTimeout(() => setOpening("steps"), OPEN_MS);
    return () => {
      clearTimeout(dock);
      clearTimeout(open);
    };
  }, [opening]);

  // A new step, and leaving the greeting or "Welcome back", move the focus to the step's heading.
  useEffect(() => {
    if (opening === "steps" && (index > 0 || firstOpening !== "steps")) heading.current?.focus();
  }, [opening, index, firstOpening]);

  const step = lesson.steps[index];
  if (!step) {
    return <Celebration childId={childId} pet={pet} headingRef={heading} planet="arabic" xp={xp} />;
  }

  /** Moves on, and keeps the place on this device; past the last step the lesson is finished. */
  const goTo = (next: number, total: number) => {
    const meaning = lesson.steps.find((item) => item.kind === "meaning");
    const underWay = next > 0 && next < lesson.steps.length;
    keepLesson(
      childId,
      underWay
        ? {
            ...(lesson.letter ? { letter: lesson.letter.code } : {}),
            ...(meaning ? { meaning: meaning.item.code } : {}),
            step: next,
            xp: total,
          }
        : undefined,
    );
    attempt.current = null;
    setAnswer(undefined);
    setTraced(false);
    setFailed(false);
    setXp(total);
    setIndex(next);
  };

  /** Saves a step, for at least the time "Selected" shows; nothing when it failed. */
  const save = async (
    key: string,
    send: (token: string, attemptId: string) => Promise<ApiResult<StepResult>>,
  ): Promise<StepResult | undefined> => {
    const session = getSession();
    if (session.status !== "signed-in") return undefined;
    setFailed(false);
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    const [result] = await Promise.all([
      send(session.token, attempt.current.id),
      wait(SELECTED_MS),
    ]);
    if (!alive.current) return undefined;
    if (!result.ok) {
      setFailed(true);
      return undefined;
    }
    attempt.current = null;
    return result.data;
  };

  const praiseThenNext = async (earned: number) => {
    await wait(PRAISE_MS);
    if (alive.current) goTo(index + 1, xp + earned);
  };

  const choose = async (kind: "questions" | "meanings", code: string, id: string) => {
    setAnswer({ id, mark: "selected" });
    const result = await save(id, (token, attemptId) =>
      answerArabic(token, childId, kind, code, id, attemptId),
    );
    if (!alive.current) return;
    if (!result) {
      setAnswer(undefined);
      return;
    }
    setAnswer({ id, mark: result.correct ? "correct" : "wrong" });
    if (result.correct) await praiseThenNext(result.xp);
  };

  const finishTrace = async (code: string) => {
    setTraced(true);
    const result = await save(code, (token, attemptId) =>
      completeLetter(token, childId, code, attemptId),
    );
    if (result) await praiseThenNext(result.xp);
  };

  // "Well done" and "You're amazing" take turns, as the two questions' frames do.
  const praise = index % 2 === 0 ? words.say.wellDone : words.say.amazing;
  let says: string | undefined;
  if (opening === "steps") {
    if (step.kind === "trace") says = traced && !failed ? praise : words.say.canDoIt;
    else if (answer?.mark === "correct") says = praise;
    else if (answer?.mark === "wrong") says = words.say.tryAgain;
  }
  let status = "";
  if (answer?.mark === "correct") status = t.correct;
  else if (answer?.mark === "wrong") status = words.wrong;

  const states = lesson.steps.map((_, at) => {
    if (opening === "greeting" || at > index) return "not-started";
    return at < index ? "done" : "current";
  });
  const labels = lesson.steps.map((item) => stepName(item, t));

  return (
    <main className="mp-cockpit ap-cockpit">
      <span aria-hidden="true" className="mp-side mp-side-start" />
      <span aria-hidden="true" className="mp-side mp-side-end" />

      <div className="mp-window">
        <SpaceBackground />
        <span aria-hidden="true" className="mp-streak mp-streak-1" />
        <span aria-hidden="true" className="mp-streak mp-streak-2" />
        <span aria-hidden="true" className="mp-streak mp-streak-3" />
        {opening === "welcome-back" && (
          <ResumeCard
            title={name(m.welcomeBack)}
            text={m.stoppedAt.replace("{step}", formatNumber(locale, index + 1))}
            progress={states}
            labels={labels}
            onContinue={() => setOpening("steps")}
            onStartOver={() => {
              goTo(0, 0);
              setOpening("steps");
            }}
          />
        )}
        {opening === "steps" && (
          // Each step starts anew: its sound plays and its answers are shuffled.
          <div key={index} className="mp-step">
            {step.kind === "trace" ? (
              <div className="ap-lesson is-trace">
                <StepHeading audioUrl={step.letter.audioUrl}>
                  <h1 ref={heading} tabIndex={-1} className="ap-prompt">
                    {words.trace.replace("{letter}", step.letter.letter)}
                  </h1>
                </StepHeading>
                <TraceLetter
                  letter={step.letter.letter}
                  done={traced}
                  onTraced={() => void finishTrace(step.letter.code)}
                />
                {failed && (
                  // The letter stays traced: only the saving is tried again.
                  <div className="ap-failed">
                    <AlertBanner tone="danger">{dict.story.saveFailed}</AlertBanner>
                    <Button variant="fun" onClick={() => void finishTrace(step.letter.code)}>
                      {t.again}
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="ap-lesson">
                <StepHeading
                  audioUrl={step.kind === "question" ? step.question.audioUrl : step.item.audioUrl}
                >
                  <h1 ref={heading} tabIndex={-1} id={questionId} className="ap-prompt">
                    {step.kind === "question" ? (
                      step.question.prompt[locale]
                    ) : (
                      <>
                        {t.meaning}{" "}
                        <span lang="ar" dir="rtl" className="ap-word">
                          {step.item.word}
                        </span>
                      </>
                    )}
                  </h1>
                </StepHeading>
                <AnswerTiles
                  labelledBy={questionId}
                  choices={step.kind === "question" ? step.question.choices : step.item.choices}
                  answer={answer}
                  onAnswer={(id) =>
                    void (step.kind === "question"
                      ? choose("questions", step.question.code, id)
                      : choose("meanings", step.item.code, id))
                  }
                />
                {failed && <AlertBanner tone="danger">{dict.story.saveFailed}</AlertBanner>}
              </div>
            )}
          </div>
        )}
      </div>

      <p className="mp-plate">
        <img src={yellowUrl} alt="" width={36} height={36} />
        <bdi>
          {step.kind === "meaning"
            ? t.plateMeaning
            : t.plateLetter.replace("{letter}", lesson.letter?.letter ?? "")}
        </bdi>
      </p>

      <div className="mp-console">
        <button type="button" className="mp-home" onClick={() => leave.current?.showModal()}>
          <HouseGlyph className="mp-home-glyph" />
          {m.home}
        </button>
        {/* "Welcome back" shows the progress on its card instead. */}
        {opening !== "welcome-back" && <MissionProgress states={states} labels={labels} />}
      </div>

      <img
        className={docked ? "mp-pet" : "mp-pet is-centre"}
        src={docked ? PET_SHIP_ART[pet].quiet : PET_SHIP_ART[pet].waving}
        alt=""
        width={256}
        height={256}
      />
      {opening === "greeting" && (
        <section
          aria-labelledby={greetingId}
          className={docked ? "mp-bubble mp-greeting is-gone" : "mp-bubble mp-greeting"}
        >
          <h1 id={greetingId} className="mp-bubble-title">
            {name(m.hi)}
          </h1>
          <p className="mp-bubble-text">{t.letsStart}</p>
          <span aria-hidden="true" className="mp-bubble-tail" />
        </section>
      )}
      {/* A lesson with the teacher about to start comes before the pet's cheers. */}
      {docked && opening !== "greeting" && reminder?.speaking ? (
        <ChildLessonBubble reminder={reminder} className="cw-lesson-cockpit" />
      ) : (
        says && (
          <p key={says} className="mp-bubble ap-say">
            <bdi>{name(says)}</bdi>
            <span aria-hidden="true" className="mp-bubble-tail" />
          </p>
        )
      )}
      <p role="status" className="sr-only">
        {status}
      </p>
      <ChildLessonStatus reminder={reminder} />

      <LeaveDialog
        dialogRef={leave}
        pet={pet}
        childName={childName}
        title={words.leaveTitle}
        words={girl ? t.girl : undefined}
      />
    </main>
  );
}

function stepName(step: LessonStep, t: ReturnType<typeof useI18n>["dict"]["arabicPlanet"]) {
  if (step.kind === "question") return t.question;
  if (step.kind === "trace") return t.tracePanel.replace("{letter}", step.letter.letter);
  return t.meaning;
}

/** The step's yellow sound button, when it has a sound, and its words. */
function StepHeading({ audioUrl, children }: { audioUrl?: string; children: ReactNode }) {
  return (
    <div className="ap-heading">
      {audioUrl && <AudioButton src={audioUrl} />}
      {children}
    </div>
  );
}
