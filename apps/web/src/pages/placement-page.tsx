import { Button } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { redirect, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { CheckIcon, CloseIcon } from "@/features/dashboard/dashboard-icons";
import {
  type OpenPlacement,
  type PlacementAnswer,
  type PlacementQuestion,
  type PlacementResult,
  type PlacementTrack,
  answerPlacement,
  listPlacements,
  startPlacement,
} from "@/features/placement/placement-api";
import { LevelReveal } from "@/features/placement/level-reveal";
import { chosenPlacement, clearPlacement } from "@/features/placement/placement-choice";
import { chosenPet } from "@/features/pet/pet-choice";
import { ChildLessonDock } from "./child-lesson-bubble";
import { type ChildPinState } from "./child-pin-page";
import { PlacementWelcome } from "./placement-welcome";
import "@/features/story/child-world.css";
import { SpaceBackground } from "@/features/story/space-background";
import { formatTemplate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { clearActiveChild, getSession } from "@/lib/session/session-store";

// C-area placement test (FE-05, BE-05): Figma "Child World · 6–8", section 3 "assessment":
// "Placement · Question (Learning Quiz layout)" for Arabic (letter tiles), "Placement · Quran"
// (word choices) and "Level reveal · Animated" (`LevelReveal`), each in Phone landscape, Tablet
// and Desktop. The test of one track, the first time the child opens its subject (`placement-choice`,
// Mohammad 11/12), then the subject itself. Before the child's first test, the "2.Welcome" screen
// (`PlacementWelcome`), whose Start opens it. The API never sends the right answers, so a choice is not marked right or wrong: "Check
// answer" moves to the next question, and the last one sends every answer and shows the level.
// The questions are the API's (sample questions for now), in the interface language. The listen
// button, the verse box, the header's planet art, XP and the moon art of the design come with
// their content.

type PlacementData = {
  childId: string;
  placement: ApiResult<OpenPlacement>;
  /** No test taken yet: the Welcome screen comes first. */
  welcome?: boolean;
} | null;

export async function loader({ params }: LoaderFunctionArgs): Promise<PlacementData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);

  // No subject chosen in this tab (a reload): the child's day.
  const chosen = chosenPlacement();
  if (!chosen) return redirect(`/${params.locale}/today`);
  const tracks = await listPlacements(session.token, child.id);
  if (!tracks.ok) return { childId: child.id, placement: tracks };
  const track = tracks.data.find((item) => item.track === chosen.track);
  // The track is placed (or not offered for this age): on to the subject.
  if (!track || track.status === "completed") {
    clearPlacement();
    return redirect(`/${params.locale}/${chosen.then}`);
  }
  const placement = await startPlacement(session.token, child.id, chosen.track);
  // 409: the subject needs no test any more (the teacher confirmed the Quran level, or it was
  // placed on another device), so the child goes on to it rather than to an error.
  if (!placement.ok && placement.error.status === 409) {
    clearPlacement();
    return redirect(`/${params.locale}/${chosen.then}`);
  }
  return {
    childId: child.id,
    placement,
    welcome: tracks.data.every((item) => item.status !== "completed"),
  };
}

export function Component() {
  const data = useLoaderData<PlacementData>();
  const { dict } = useI18n();
  const [started, setStarted] = useState(false);

  return (
    <div className="child-world" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={dict.placement.title} />
      {data?.placement.ok ? (
        data.welcome && !started ? (
          <PlacementWelcome onStart={() => setStarted(true)} />
        ) : (
          // A new test (the next track) starts from its first question.
          <Quiz key={data.placement.data.id} childId={data.childId} test={data.placement.data} />
        )
      ) : (
        <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-4">
          <LoadFailed />
        </main>
      )}
      {data && <ChildLessonDock pet={chosenPet(data.childId) ?? "cat"} />}
    </div>
  );
}

// The section's glass: white at 3% with a 16% border (world/glass/fill and border).
const GLASS =
  "border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] backdrop-blur-md text-ink";
const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";
const CHOICE_FOCUS =
  "has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus";
// The progress fill is the subject's colour: world/planet/arabic and world/planet/quran.
const SUBJECT_FILL: Record<PlacementTrack, string> = {
  arabic: "bg-[#ffc53d]",
  quran: "bg-[#7c5cff]",
};
// The answer's width beside the question on a phone held sideways (Answer, Fixed), and the
// Quran answer's tighter gap there.
const ANSWER_SIDEWAYS: Record<PlacementTrack, string> = {
  arabic: "phone-landscape:w-[408px]",
  quran: "phone-landscape:w-[362px] phone-landscape:gap-3",
};

function Quiz({ childId, test }: { childId: string; test: OpenPlacement }) {
  const { dict, locale } = useI18n();
  const t = dict.placement;
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<PlacementAnswer[]>([]);
  const [choice, setChoice] = useState<string>();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<PlacementResult>();
  const heading = useRef<HTMLHeadingElement>(null);
  const question = test.questions[index]!;
  const total = test.questions.length;

  // Each new question (and the result) is announced from its heading.
  useEffect(() => heading.current?.focus(), [index, result]);

  // Leaving child mode opens the child's PIN screen, as Log Out does.
  function exit() {
    clearActiveChild();
    const state: ChildPinState = { childId };
    void navigate(`/${locale}/child-pin`, { state });
  }

  async function next() {
    if (!choice) return;
    const given = [...answers.slice(0, index), { code: question.code, choice }];
    setAnswers(given);
    if (index + 1 < total) {
      setIndex(index + 1);
      setChoice(undefined);
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSending(true);
    setFailed(false);
    const sent = await answerPlacement(session.token, childId, test.id, given);
    setSending(false);
    if (sent.ok) setResult(sent.data);
    else setFailed(true);
  }

  if (result) {
    // The button goes back to the loader, which opens the subject the child chose.
    return (
      <LevelReveal
        level={result.level}
        track={test.track}
        heading={heading}
        next={`/${locale}/placement`}
      />
    );
  }

  const progress = Math.round((index / total) * 100);
  const select = (id: string) => setChoice(id);

  return (
    <div className="flex min-h-dvh flex-col gap-3 p-4 phone-landscape:px-12 tablet:gap-6 tablet:px-10 tablet:pt-6 tablet:pb-10 desktop:px-16 desktop:pt-8">
      {/* Quest header: Close (X) and Quest progress, in glass. */}
      <header className="flex items-center gap-3 tablet:gap-4">
        <button
          type="button"
          onClick={exit}
          aria-label={dict.childMode.exit}
          className={`grid size-10 shrink-0 place-items-center rounded-full tablet:size-11 desktop:size-12 ${GLASS} ${FOCUS_RING}`}
        >
          <CloseIcon className="size-6" />
        </button>
        <div
          className={`flex min-w-0 flex-1 flex-col gap-0.5 rounded-full px-3 py-2 tablet:gap-1 ${GLASS}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span id="quiz-progress" className="text-sm leading-5 font-medium text-ink-muted">
              {t.progress}
            </span>
            <span
              dir="ltr"
              className="text-[15px] leading-[22px] font-bold text-ink tablet:text-base tablet:leading-6"
            >
              {formatTemplate(locale, t.count, { index: index + 1, total })}
            </span>
          </div>
          <div
            role="progressbar"
            aria-labelledby="quiz-progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={index}
            className="h-1.5 overflow-hidden rounded-[3px] bg-[rgb(255_255_255/0.16)] tablet:h-2 tablet:rounded"
          >
            <span
              className={`block h-full rounded transition-[width] duration-300 ${SUBJECT_FILL[test.track]}`}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </header>

      {/* Quiz body: the assessment panel (glass, no guide character), centred in the space under
          the header, at most the frames' 872×568 (tablet) and 1182×768 (desktop). On a phone held
          sideways the question sits beside the answer. */}
      <main
        className={`m-auto flex w-full flex-1 flex-col items-center justify-center gap-5 rounded-[28px] px-5 py-4 phone-landscape:flex-row tablet:max-h-[568px] tablet:max-w-[872px] tablet:gap-6 tablet:rounded-[32px] tablet:px-10 tablet:py-7 desktop:max-h-[768px] desktop:max-w-[1182px] desktop:gap-7 desktop:rounded-[40px] desktop:px-14 desktop:py-9 ${GLASS}`}
      >
        <h1
          ref={heading}
          tabIndex={-1}
          className={`text-center text-lg font-bold text-ink focus:outline-none phone-landscape:min-w-0 phone-landscape:flex-1 phone-landscape:text-start tablet:text-2xl desktop:text-[32px] ${
            locale === "ar"
              ? "leading-7 tablet:leading-9 desktop:leading-12"
              : "leading-6 tablet:leading-8 desktop:leading-10"
          }`}
        >
          {question.prompt[locale]}
        </h1>

        <div
          className={`flex w-full flex-col gap-4 phone-landscape:shrink-0 tablet:gap-6 desktop:gap-8 ${ANSWER_SIDEWAYS[test.track]}`}
        >
          <fieldset>
            <legend className="sr-only">{question.prompt[locale]}</legend>
            {test.track === "quran" ? (
              <WordChoices question={question} choice={choice} onSelect={select} />
            ) : (
              <LetterTiles question={question} choice={choice} onSelect={select} />
            )}
          </fieldset>

          {failed && (
            <p role="alert" className="text-center text-danger">
              {t.sendFailed}
            </p>
          )}
          <Button fullWidth disabled={!choice} loading={sending} onClick={() => void next()}>
            {t.check}
          </Button>
        </div>
      </main>
    </div>
  );
}

type ChoicesProps = {
  question: PlacementQuestion;
  choice: string | undefined;
  onSelect: (id: string) => void;
};

/**
 * Learning/Letter tile (the Arabic test): a chunky tile with a darker bottom edge. Selected is the
 * violet face, border and edge with a check badge in the corner. The tile has no RTL variant, so
 * it is laid out left to right (the badge stays on the right) and the word keeps its own
 * direction. Sizes: Phone landscape, Tablet, Desktop.
 */
function LetterTiles({ question, choice, onSelect }: ChoicesProps) {
  const { locale } = useI18n();
  return (
    <div className="flex flex-wrap justify-center gap-3 tablet:gap-4 desktop:gap-5">
      {question.choices.map((option) => {
        const selected = option.id === choice;
        return (
          <label
            key={option.id}
            dir="ltr"
            className={`relative mb-[4px] flex min-h-[113px] min-w-[93px] cursor-pointer items-center justify-center rounded-[20px] px-1 text-center text-[41px] leading-[61px] font-extrabold text-ink tablet:mb-[8px] tablet:min-h-[218px] tablet:min-w-[179px] tablet:rounded-[39px] tablet:px-2 tablet:text-[78px] tablet:leading-[118px] desktop:mb-[9px] desktop:min-h-[234px] desktop:min-w-[192px] desktop:rounded-[42px] desktop:text-[84px] desktop:leading-[126px] ${CHOICE_FOCUS} ${
              selected
                ? "border-[2.2px] border-control-hover bg-secondary shadow-[0_4px_0_var(--tibyan-control-hover)] tablet:border-[4.2px] tablet:shadow-[0_8px_0_var(--tibyan-control-hover)] desktop:border-[4.5px] desktop:shadow-[0_9px_0_var(--tibyan-control-hover)]"
                : "border-[1.45px] border-control bg-surface shadow-[0_4px_0_var(--tibyan-secondary-edge)] tablet:border-[2.8px] tablet:shadow-[0_8px_0_var(--tibyan-secondary-edge)] desktop:border-[3px] desktop:shadow-[0_9px_0_var(--tibyan-secondary-edge)]"
            }`}
          >
            <input
              type="radio"
              name={question.code}
              value={option.id}
              checked={selected}
              onChange={() => onSelect(option.id)}
              className="sr-only"
            />
            <bdi>{option[locale]}</bdi>
            {selected && (
              <span
                aria-hidden="true"
                className="absolute end-1 top-1 grid size-5 place-items-center rounded-full bg-primary text-on-primary tablet:end-2 tablet:top-2 tablet:size-[39px] desktop:size-[42px]"
              >
                <CheckIcon className="size-3 tablet:size-[22px] desktop:size-6" />
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}

/**
 * The word choices of "Placement · Quran" (Learning/Word tile): the letter tile's look, a face with
 * a 6px darker edge under it, side by side and centred, each up to 130 (phone), 220 (tablet) or
 * 280px (desktop) wide. Selected is the violet face, border and edge with a check badge 8px from
 * the top end corner. Its 3px border is the 2px one and a 1px inset ring, so selecting never
 * changes a tile's width. Amiri Quran is the design's font for these Arabic words, so it is used in the
 * Arabic interface only. The design's words are short; a longer one (the sample questions have
 * some) wraps inside its tile, so the line height is tighter than the design's 41/54/68px, which
 * is for one line: the tile keeps the design's height from its min-height. Sizes: Phone
 * landscape, Tablet, Desktop.
 */
function WordChoices({ question, choice, onSelect }: ChoicesProps) {
  const { locale } = useI18n();
  const font = locale === "ar" ? "font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif]" : "";
  return (
    <div className="flex justify-center gap-2.5 tablet:gap-4 desktop:gap-5">
      {question.choices.map((option) => {
        const selected = option.id === choice;
        return (
          <label
            key={option.id}
            className={`relative mb-[6px] flex min-h-[91px] max-w-[130px] min-w-0 flex-1 cursor-pointer items-center justify-center rounded-[28px] border-2 px-4 py-2 text-center text-2xl font-normal text-ink tablet:min-h-[122px] tablet:max-w-[220px] tablet:px-6 tablet:py-3 tablet:text-[32px] desktop:min-h-[156px] desktop:max-w-[280px] desktop:py-4 desktop:text-[40px] ${locale === "ar" ? "desktop:px-8" : "desktop:px-2"} ${font} ${CHOICE_FOCUS} ${
              selected
                ? "border-control-hover bg-secondary shadow-[inset_0_0_0_1px_var(--tibyan-control-hover),0_6px_0_var(--tibyan-control-hover)]"
                : "border-control bg-surface shadow-[0_6px_0_var(--tibyan-secondary-edge)]"
            }`}
          >
            <input
              type="radio"
              name={question.code}
              value={option.id}
              checked={selected}
              onChange={() => onSelect(option.id)}
              className="sr-only"
            />
            <bdi className="min-w-0 leading-[1.2] break-words">{option[locale]}</bdi>
            {selected && (
              <span
                aria-hidden="true"
                className="absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-primary text-on-primary tablet:size-6 desktop:size-7"
              >
                <CheckIcon className="size-[11.43px] tablet:size-[13.71px] desktop:size-4" />
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
