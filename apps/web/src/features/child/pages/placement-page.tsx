import { Button } from "@tibyan/ui";
import { ParentGateDialog } from "@/features/child/components/parent-gate-dialog";
import { useEffect, useRef, useState } from "react";
import { redirect, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import {
  type PlacementState,
  type PlacementStep,
  type PlacementTrack,
  answerPlacement,
  isReading,
  listPlacements,
  readPlacement,
  startPlacement,
} from "@/shared/api/placement-api";
import { LevelReveal } from "@/features/child/components/placement/level-reveal";
import { skipPlacement, tracksToPlace } from "@/features/child/utils/placement-needed";
import { chosenPet } from "@/features/child/utils/pet-choice";
import { noticeSeen, rememberNotice } from "@/features/child/utils/session-state";
import { ChildLessonDock } from "@/features/child/components/child-lesson-bubble";
import type { ChildPinState } from "./child-pin-page";
import { MicCheck, micCheckPassed } from "@/features/child/components/placement-mic-check";
import { ReadAloud } from "@/features/child/components/placement-read-aloud";
import { PlacementWelcome } from "@/features/child/components/placement-welcome";
import { AiNotice } from "@/features/child/components/ai-notice";
import { AudioButton } from "@/features/child/components/arabic/audio-button";
import "@/features/child/styles/arabic-planet.css";
import "@/shared/styles/child-world.css";
import { SpaceBackground } from "@/shared/components/space-background";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import { clearActiveChild, getSession } from "@/shared/session/session-store";
import {
  Verse,
  Letters,
  LetterTiles,
  WordChoices,
} from "@/features/child/components/placement/quest-choices";
import { Break } from "@/features/child/components/placement/quest-break";
import { QuestHeader, GLASS } from "@/features/child/components/placement/quest-header";

// The placement test (FE-05, BE-05): Arabic, then Quran. The API leads it, and gives the level only at the end.

type PlacementData = {
  childId: string;
  placement: ApiResult<PlacementState>;
  /** No test taken yet: the Welcome screen comes first. */
  welcome?: boolean;
} | null;

/** Reads the placement test, where the child stopped. */
export async function loader({ params }: LoaderFunctionArgs): Promise<PlacementData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/dashboard`);

  const tracks = await listPlacements(session.token, child.id);
  if (!tracks.ok) return { childId: child.id, placement: tracks };
  for (const track of tracksToPlace(child.id, tracks.data)) {
    const placement = await startPlacement(session.token, child.id, track);
    // 409 (no test any more) and 404 (none for this age): on to the next one, rather than an error.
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

/** The placement test, after its welcome. */
export function Component() {
  const data = useLoaderData<PlacementData>();
  const { dict } = useI18n();
  const [started, setStarted] = useState(false);
  const [gate, setGate] = useState(false);

  return (
    <div className="child-world" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={dict.placement.title} />
      {data?.placement.ok ? (
        data.welcome && !started ? (
          <PlacementWelcome onStart={() => setStarted(true)} onBack={() => setGate(true)} />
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
      {gate && data && <ParentGateDialog childId={data.childId} onClose={() => setGate(false)} />}
    </div>
  );
}

/** Changes with each question, so that nothing of the last one stays. */
const questKey = (state: PlacementState) =>
  state.status === "in_progress" ? `${state.id}/${state.item.code}` : state.id;

// The answer's width beside the question on a phone held sideways, and the Quran answer's tighter gap.
const ANSWER_SIDEWAYS: Record<PlacementTrack, string> = {
  arabic: "phone-landscape:w-[408px]",
  quran: "phone-landscape:w-[362px] phone-landscape:gap-3",
};

/** The parts of each track, for its progress. How many items a part has follows the answers. */
const STEPS: Record<PlacementTrack, PlacementStep[]> = {
  arabic: ["letters", "words", "reading"],
  quran: ["quran_circle", "passage"],
};

/** One question of the test at a time. */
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
      <QuestHeader exit={exit} step={step} steps={steps} track={track} progress={progress} />

      {/* The question's panel, centred under the header. On a phone held sideways the answer sits beside it. */}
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
