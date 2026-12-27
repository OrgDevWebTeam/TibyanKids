import { Button, buttonClasses } from "@tibyan/ui";
import { type RefObject, useEffect, useRef, useState } from "react";
import { Link, redirect, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { CheckIcon, CloseIcon } from "@/shared/components/dashboard-icons";
import {
  type DonePlacement,
  type PlacementAyah,
  type PlacementQuestion,
  type PlacementState,
  type PlacementStep,
  type PlacementTrack,
  answerPlacement,
  isReading,
  listPlacements,
  readPlacement,
  startPlacement,
} from "@/shared/api/placement-api";
import { LevelReveal, XpBadge } from "@/features/child/components/placement/level-reveal";
import { QuestPlanet } from "@/features/child/components/placement/quest-planet";
import { skipPlacement, tracksToPlace } from "@/features/child/utils/placement-needed";
import { chosenPet } from "@/features/child/utils/pet-choice";
import { noticeSeen, rememberNotice } from "@/features/child/utils/session-state";
import { ChildLessonDock } from "@/features/child/components/child-lesson-bubble";
import { type ChildPinState } from "./child-pin-page";
import { MicCheck, micCheckPassed } from "@/features/child/components/placement-mic-check";
import { ReadAloud } from "@/features/child/components/placement-read-aloud";
import { PlacementWelcome } from "@/features/child/components/placement-welcome";
import { AiNotice } from "@/features/child/components/ai-notice";
import { AudioButton } from "@/features/child/components/arabic/audio-button";
import "@/features/child/styles/arabic-planet.css";
import "@/shared/styles/child-world.css";
import { SpaceBackground } from "@/shared/components/space-background";
import { formatTemplate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { clearActiveChild, getSession } from "@/shared/session/session-store";

// C-area placement test (FE-05, BE-05): Figma "Child World · 6–8", section 3 "assessment":
// "Placement · Question (Learning Quiz layout)" for Arabic (letter tiles), "Placement · Quran"
// (word choices) and "Level reveal · Animated" (`LevelReveal`), each in Phone landscape, Tablet
// and Desktop. An Arabic part, then a Quran part, before the child chooses a pet and sees the planets
// (`placement-needed`). Before the child's first one, the "2.Welcome" screen (`PlacementWelcome`),
// whose Start opens it; between the two, a break (`Break`).
// The API leads the test (docs/ai/placement-test-design.md): it gives one item, and each answer or
// reading returns the next one, so a child who left goes on from the open item. It never says
// whether an answer was right, and gives the level, by name, only at the end. An item is a question
// with choices (with a letter's recording to listen to, a word, or an ayah above them), or a word or
// an ayah to read aloud. The design has no frame for reading aloud: it takes the question's panel,
// with the Quran planet's recorder. The AI notice comes before the child's first recited ayah.

type PlacementData = {
  childId: string;
  placement: ApiResult<PlacementState>;
  /** No test taken yet: the Welcome screen comes first. */
  welcome?: boolean;
} | null;

export async function loader({ params }: LoaderFunctionArgs): Promise<PlacementData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);

  const tracks = await listPlacements(session.token, child.id);
  if (!tracks.ok) return { childId: child.id, placement: tracks };
  for (const track of tracksToPlace(child.id, tracks.data)) {
    const placement = await startPlacement(session.token, child.id, track);
    // 409: no test any more (the teacher confirmed the Quran level, or it was placed on another
    // device). 404: no test for this age yet. On to the next one, rather than an error.
    if (!placement.ok && (placement.error.status === 409 || placement.error.status === 404)) {
      skipPlacement(child.id, track);
      continue;
    }
    return {
      childId: child.id,
      placement,
      welcome: tracks.data.every((item) => item.status !== "completed"),
    };
  }
  // Nothing left to place: the child's day, which asks for a pet first.
  return redirect(`/${params.locale}/today`);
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
          // Another test, or another item of it opened by the loader, starts afresh.
          <Quest
            key={questKey(data.placement.data)}
            childId={data.childId}
            first={data.placement.data}
          />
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

const questKey = (state: PlacementState) =>
  state.status === "in_progress" ? `${state.id}/${state.item.code}` : state.id;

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

/** The parts of each track, for its progress. How many items a part has follows the answers. */
const STEPS: Record<PlacementTrack, PlacementStep[]> = {
  arabic: ["letters", "words", "reading"],
  quran: ["quran_circle", "passage"],
};

function Quest({ childId, first }: { childId: string; first: PlacementState }) {
  const { dict, locale } = useI18n();
  const t = dict.placement;
  const navigate = useNavigate();
  const [state, setState] = useState(first);
  const [choice, setChoice] = useState<string>();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [noticed, setNoticed] = useState(() => noticeSeen(childId));
  // The parts of the test whose microphone check passed here (placement-mic-check.tsx)
  const [heard, setHeard] = useState<string[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const open = state.status === "in_progress" ? state.item.code : state.status;
  const micChecked =
    state.status !== "in_progress" || heard.includes(state.id) || micCheckPassed(state.id);

  // Each new item (and the end of a part) is announced from its heading.
  useEffect(() => heading.current?.focus(), [open, noticed, micChecked]);

  // Leaving child mode opens the child's PIN screen, as Log Out does.
  function exit() {
    clearActiveChild();
    const state: ChildPinState = { childId };
    void navigate(`/${locale}/child-pin`, { state });
  }

  /** Sends an answer or a reading, and shows what the API says comes next. */
  async function goOn(send: (token: string) => Promise<ApiResult<PlacementState>>) {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSending(true);
    setFailed(false);
    const sent = await send(session.token);
    setSending(false);
    if (sent.ok) {
      setChoice(undefined);
      setState(sent.data);
    } else if (sent.error.kind === "conflict") {
      // Finished or stopped elsewhere: the loader opens what is left.
      void navigate(`/${locale}/placement`, { replace: true });
    } else {
      setFailed(true);
    }
  }

  if (state.status === "completed") {
    // The button goes back to the loader, which opens the next part or the child's day.
    const next = `/${locale}/placement`;
    return state.next || !state.level ? (
      <Break done={state} heading={heading} next={next} />
    ) : (
      <LevelReveal level={state.level} xp={state.xp} heading={heading} next={next} />
    );
  }

  const { id, track, item } = state;
  const reading = isReading(item);
  const audioUrl = reading ? undefined : item.audioUrl;
  const steps = STEPS[track];
  const step = steps.indexOf(item.step) + 1;
  // The open part counts, as in the frames: "2 / 5" is "Fill 40%".
  const progress = Math.round((step / steps.length) * 100);
  const read = (audio: Blob | null) =>
    goOn((token) => readPlacement(token, childId, id, item.code, audio));

  /** Without the microphone: everything left to read counts as not heard, so the test goes on. */
  const withoutMic = () =>
    goOn(async (token) => {
      let now: ApiResult<PlacementState> = { ok: true, data: state };
      while (now.ok && now.data.status === "in_progress" && isReading(now.data.item)) {
        now = await readPlacement(token, childId, now.data.id, now.data.item.code, null, {
          withoutMicrophone: true,
        });
      }
      return now;
    });

  // Before the first recited ayah is checked (SECURITY-GATES, manual check C).
  if (item.kind === "read_ayah" && !noticed) {
    return (
      <main className="relative min-h-dvh">
        <AiNotice
          onAccept={() => {
            rememberNotice(childId);
            setNoticed(true);
          }}
        />
      </main>
    );
  }

  // Before the first reading of each part: does the microphone give real sound?
  if (reading && !micChecked) {
    return (
      <main className="relative min-h-dvh">
        <MicCheck
          placementId={id}
          onPassed={() => setHeard((ids) => [...ids, id])}
          onWithoutMic={() => void withoutMic()}
          sending={sending}
          failed={failed}
        />
      </main>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col gap-3 p-4 phone-landscape:px-12 tablet:gap-6 tablet:px-10 tablet:pt-6 tablet:pb-10 desktop:px-16 desktop:pt-8">
      {/* Quest header: Close (X) and Quest progress, in glass, then the subject's planet. */}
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
              {formatTemplate(locale, t.count, { index: step, total: steps.length })}
            </span>
          </div>
          <div
            role="progressbar"
            aria-labelledby="quiz-progress"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={step}
            className="h-1.5 overflow-hidden rounded-[3px] bg-[rgb(255_255_255/0.16)] tablet:h-2 tablet:rounded"
          >
            <span
              className={`block h-full rounded transition-[width] duration-300 ${SUBJECT_FILL[track]}`}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
        <QuestPlanet track={track} />
      </header>

      {/* Quiz body: the assessment panel (glass, no guide character), centred in the space under
          the header, at most the frames' 872×568 (tablet) and 1182×768 (desktop). On a phone held
          sideways the question sits beside the answer. */}
      <main
        className={`m-auto flex w-full flex-1 flex-col items-center justify-center gap-5 rounded-[28px] px-5 py-4 phone-landscape:flex-row tablet:max-h-[568px] tablet:max-w-[872px] tablet:gap-6 tablet:rounded-[32px] tablet:px-10 tablet:py-7 desktop:max-h-[768px] desktop:max-w-[1182px] desktop:gap-7 desktop:rounded-[40px] desktop:px-14 desktop:py-9 ${GLASS}`}
      >
        {/* Question row: the sound, then the question. */}
        <div className="flex items-center justify-center gap-3 phone-landscape:min-w-0 phone-landscape:flex-1 phone-landscape:justify-start tablet:gap-4">
          {audioUrl && (
            <span className="contents [--ap-accent-edge:rgb(0_0_0/0.25)] [--ap-accent:#ff7a59] [--ap-audio:49px] tablet:[--ap-audio:66px] desktop:[--ap-audio:85px]">
              <AudioButton key={item.code} src={audioUrl} />
            </span>
          )}
          <h1
            ref={heading}
            tabIndex={-1}
            className={`min-w-0 text-lg font-bold text-ink focus:outline-none phone-landscape:text-start tablet:text-2xl desktop:text-[32px] ${audioUrl ? "" : "text-center"} ${
              locale === "ar"
                ? "leading-7 tablet:leading-9 desktop:leading-12"
                : "leading-6 tablet:leading-8 desktop:leading-10"
            }`}
          >
            {item.prompt[locale]}
          </h1>
        </div>

        <div
          className={`flex w-full flex-col gap-4 phone-landscape:shrink-0 tablet:gap-6 desktop:gap-8 ${ANSWER_SIDEWAYS[track]}`}
        >
          {item.ayah && <Verse ayah={item.ayah} named={reading} />}
          {reading
            ? item.word && <Letters text={item.word} />
            : item.text && <Letters text={item.text} />}

          {failed && (
            <p
              role="alert"
              className={`text-center text-danger ${reading ? "text-lg tablet:text-xl desktop:text-2xl" : ""}`}
            >
              {t.sendFailed}
            </p>
          )}
          {state.notice === "not_checked" && !failed && (
            <p
              role="status"
              className="text-center text-lg font-medium text-ink tablet:text-xl desktop:text-2xl"
            >
              {t.notChecked}
            </p>
          )}
          {reading ? (
            <ReadAloud
              item={item}
              checking={sending}
              onRead={(audio) => void read(audio)}
              onWithoutMic={() => void withoutMic()}
            />
          ) : (
            <>
              <fieldset>
                <legend className="sr-only">{item.prompt[locale]}</legend>
                {track === "quran" ? (
                  <WordChoices question={item} choice={choice} onSelect={setChoice} />
                ) : (
                  <LetterTiles question={item} choice={choice} onSelect={setChoice} />
                )}
              </fieldset>
              <Button
                fullWidth
                disabled={!choice}
                loading={sending}
                onClick={() =>
                  choice &&
                  void goOn((token) =>
                    answerPlacement(token, childId, id, { code: item.code, choice }),
                  )
                }
              >
                {t.check}
              </Button>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

// The design's font for Quran words (Quran/Verse): only Arabic letters are in it.
const VERSE_FONT = "font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif]";

const BOX =
  "mx-auto max-w-full rounded-3xl border-[1.71px] border-[rgb(255_255_255/0.16)] bg-[#120c2b] px-4 py-1.5 text-center text-[#f3f0ff] tablet:rounded-[34px] tablet:px-7 tablet:py-3 desktop:py-4";

/**
 * "Verse": an ayah, on bg/reading in a glass border, centred. Its surah and number are over it when
 * the child reads it (`named`). On tablets and desktops it is larger than the design's 28/32px, so a
 * child sees the harakat and the dagger alif well.
 */
export function Verse({ ayah, named }: { ayah: PlacementAyah; named: boolean }) {
  const { dict, locale } = useI18n();
  return (
    <div className="flex flex-col items-center gap-2">
      {named && (
        <p className="text-sm font-medium text-ink-muted">
          {formatTemplate(locale, dict.placement.ayah, { ayah: ayah.ayah }).replace(
            "{surah}",
            ayah.surahName[locale],
          )}
        </p>
      )}
      <p
        dir="rtl"
        lang="ar"
        className={`${BOX} text-2xl leading-12 tablet:text-5xl tablet:leading-[1.9] desktop:text-[60px] desktop:leading-[1.9] ${VERSE_FONT}`}
      >
        {ayah.text}
      </p>
    </div>
  );
}

/** A word, or the letters to join: the same box, larger, in the Arabic planet's letters. */
export function Letters({ text }: { text: string }) {
  return (
    <p
      dir="rtl"
      lang="ar"
      className={`${BOX} text-[34px] leading-[1.6] font-bold tablet:text-5xl tablet:leading-[1.6] desktop:text-[56px] desktop:leading-[1.6]`}
    >
      {text}
    </p>
  );
}

/** Between the two parts: well done, the XP, and on to the Quran planet. No level yet. */
function Break({
  done,
  heading,
  next,
}: {
  done: DonePlacement;
  heading: RefObject<HTMLHeadingElement | null>;
  next: string;
}) {
  const { dict } = useI18n();
  const t = dict.placement;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 text-center tablet:gap-8">
      {done.xp > 0 && <XpBadge xp={done.xp} steps={BREAK_STEPS_MS} />}
      <QuestPlanet track={done.next ?? done.track} />
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-2xl leading-9 font-bold text-ink focus:outline-none tablet:text-[40px] tablet:leading-[60px]"
      >
        {t.breakTitle}
      </h1>
      <Link to={next} className={`${buttonClasses("fun")} w-[206px] tablet:w-[320px]`}>
        {t.breakNext}
      </Link>
    </main>
  );
}

/** The break has no reveal to wait for, so its XP counts up at once. */
const BREAK_STEPS_MS: readonly number[] = [150, 250, 400, 550, 650];

const isArabic = (text: string) => /[\u0620-\u064a]/.test(text);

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
export function LetterTiles({ question, choice, onSelect }: ChoicesProps) {
  const { locale } = useI18n();
  // Four choices keep to one row, down to a tablet held upright (768px): the tiles follow its width.
  // Whole words are smaller than letters, and follow it too.
  const size = question.choices.some((option) => option[locale].length > 2)
    ? "min-w-[80px] text-[28px] tablet:min-w-[min(15vw,160px)] tablet:text-[min(5.8vw,60px)] desktop:min-w-[192px] desktop:text-[72px]"
    : "min-w-[93px] text-[41px] tablet:min-w-[min(18vw,179px)] tablet:text-[78px] desktop:min-w-[192px] desktop:text-[84px]";
  return (
    <div className="flex flex-wrap justify-center gap-3 tablet:gap-4 desktop:gap-5">
      {question.choices.map((option) => {
        const selected = option.id === choice;
        return (
          <label
            key={option.id}
            dir="ltr"
            className={`relative mb-[4px] flex min-h-[113px] cursor-pointer items-center justify-center rounded-[20px] px-1 text-center ${size} leading-[61px] font-extrabold text-ink tablet:mb-[8px] tablet:min-h-[218px] tablet:rounded-[39px] tablet:px-2 tablet:leading-[118px] desktop:mb-[9px] desktop:min-h-[234px] desktop:rounded-[42px] desktop:leading-[126px] ${CHOICE_FOCUS} ${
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
            <bdi lang={isArabic(option[locale]) ? "ar" : undefined}>{option[locale]}</bdi>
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
 * changes a tile's width. Amiri Quran is the design's font for these Arabic words; a number keeps
 * the interface's. The design's words are short; a longer one wraps inside its tile, so the line height is tighter than the design's 41/54/68px, which
 * is for one line: the tile keeps the design's height from its min-height. Sizes: Phone
 * landscape, Tablet, Desktop.
 */
export function WordChoices({ question, choice, onSelect }: ChoicesProps) {
  const { locale } = useI18n();
  return (
    <div className="flex justify-center gap-2.5 tablet:gap-4 desktop:gap-5">
      {question.choices.map((option) => {
        const selected = option.id === choice;
        return (
          <label
            key={option.id}
            className={`relative mb-[6px] flex min-h-[91px] max-w-[130px] min-w-0 flex-1 cursor-pointer items-center justify-center rounded-[28px] border-2 px-4 py-2 text-center text-2xl font-normal text-ink tablet:min-h-[122px] tablet:max-w-[220px] tablet:px-6 tablet:py-3 tablet:text-[32px] desktop:min-h-[156px] desktop:max-w-[280px] desktop:py-4 desktop:text-[40px] ${locale === "ar" ? "desktop:px-8" : "desktop:px-2"} ${isArabic(option[locale]) ? VERSE_FONT : ""} ${CHOICE_FOCUS} ${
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
            <bdi
              lang={isArabic(option[locale]) ? "ar" : undefined}
              className="min-w-0 leading-[1.2] break-words"
            >
              {option[locale]}
            </bdi>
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
