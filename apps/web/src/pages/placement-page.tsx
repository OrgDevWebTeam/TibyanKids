import { Button, buttonClasses } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { Link, redirect, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { CheckIcon, CloseIcon } from "@/features/dashboard/dashboard-icons";
import {
  type OpenPlacement,
  type PlacementAnswer,
  type PlacementResult,
  answerPlacement,
  listPlacements,
  startPlacement,
} from "@/features/placement/placement-api";
import "@/features/story/child-world.css";
import { PlanetComplete } from "@/features/story/planet";
import { SpaceBackground } from "@/features/story/space-background";
import { formatTemplate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { clearActiveChild, getSession } from "@/lib/session/session-store";

// C-area placement test (FE-05, BE-05): Figma "Child World · 6–8", section 12, "Placement ·
// Question (Learning Quiz layout)" and "Placement · Result + Level reveal (merged)". One test per
// track (Quran, then Arabic) that is not done yet. The API never sends the right answers, so a
// choice is not marked right or wrong: "Check answer" moves to the next question, and the last
// one sends every answer and shows the level. The questions are the API's (sample questions for
// now), in the interface language. The audio button, the guide's voice, XP and the moon art of
// the design come with their content.

type PlacementData = { childId: string; placement: ApiResult<OpenPlacement> } | null;

export async function loader({ params }: LoaderFunctionArgs): Promise<PlacementData | Response> {
  const session = getSession();
  if (session.status !== "signed-in") return redirect(`/${params.locale}/sign-in`);
  const child = session.activeChild;
  if (!child) return redirect(`/${params.locale}/profiles`);

  const tracks = await listPlacements(session.token, child.id);
  if (!tracks.ok) return { childId: child.id, placement: tracks };
  const next = tracks.data.find((track) => track.status !== "completed");
  // Every track is placed: the child's day.
  if (!next) return redirect(`/${params.locale}/today`);
  return {
    childId: child.id,
    placement: await startPlacement(session.token, child.id, next.track),
  };
}

export function Component() {
  const data = useLoaderData<PlacementData>();
  const { dict } = useI18n();

  return (
    <div className="child-world" data-theme="dark">
      <SpaceBackground />
      <PageTitle title={dict.placement.title} />
      {data?.placement.ok ? (
        // A new test (the next track) starts from its first question.
        <Quiz key={data.placement.data.id} childId={data.childId} test={data.placement.data} />
      ) : (
        <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-4">
          <LoadFailed />
        </main>
      )}
    </div>
  );
}

const GLASS =
  "border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.08)] backdrop-blur-md text-[#f3f0ff]";
const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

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

  function exit() {
    clearActiveChild();
    void navigate(`/${locale}/profiles`);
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
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 py-10 text-center">
        <PlanetComplete domain={test.track} />
        <p className="text-lg leading-6 font-bold text-[#a99bdb]">{t.didIt}</p>
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-[32px] leading-10 font-extrabold text-[#f3f0ff] focus:outline-none sm:text-[40px] sm:leading-[48px]"
        >
          {t.level.replace("{level}", String(result.level))}
        </h1>
        <p className="text-[#a99bdb]">{t.tracks[test.track]}</p>
        {/* Back to the loader: the next track's test, or the child's day. */}
        <Link to={`/${locale}/placement`} className={buttonClasses("fun", "lg")}>
          {t.enterWorld}
        </Link>
      </main>
    );
  }

  const progress = Math.round((index / total) * 100);

  return (
    <>
      <header className="flex items-center gap-4 px-4 py-4 sm:px-8">
        <button
          type="button"
          onClick={exit}
          aria-label={dict.childMode.exit}
          className={`grid size-12 shrink-0 place-items-center rounded-full ${GLASS} ${FOCUS_RING}`}
        >
          <CloseIcon className="size-6" />
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex justify-between text-sm leading-5 font-medium text-[#a99bdb]">
            <span id="quiz-progress">{t.progress}</span>
            <span dir="ltr">{formatTemplate(locale, t.count, { index: index + 1, total })}</span>
          </div>
          <div
            role="progressbar"
            aria-labelledby="quiz-progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={index}
            className="h-2 overflow-hidden rounded-full bg-[rgb(255_255_255/0.12)]"
          >
            <span
              className="block h-full rounded-full bg-[#3ddc97] transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[720px] flex-col items-center gap-8 px-4 py-8 sm:py-16">
        <div className="rounded-[20px] bg-[#f3f0ff] px-6 py-4 text-center shadow-[0_4px_0_#a99bdb]">
          <h1
            ref={heading}
            tabIndex={-1}
            className="text-xl leading-7 font-bold text-[#1a1238] focus:outline-none sm:text-2xl sm:leading-8"
          >
            {question.prompt[locale]}
          </h1>
        </div>

        <fieldset className="w-full">
          <legend className="sr-only">{question.prompt[locale]}</legend>
          <div className="flex flex-wrap justify-center gap-4">
            {question.choices.map((option) => {
              const selected = option.id === choice;
              return (
                <label
                  key={option.id}
                  className={`relative flex min-h-[120px] min-w-[140px] flex-1 cursor-pointer items-center justify-center rounded-[28px] border-[2.4px] px-4 pb-1.5 text-center text-2xl font-extrabold shadow-[0_6px_0_#050313] has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus sm:min-h-[187px] sm:max-w-[200px] ${
                    selected
                      ? "border-[#b9a5ff] bg-[#2a1f5c] text-[#f3f0ff]"
                      : "border-[#6c639c] bg-[#1e1645] text-[#f3f0ff]"
                  }`}
                >
                  <input
                    type="radio"
                    name={question.code}
                    value={option.id}
                    checked={selected}
                    onChange={() => setChoice(option.id)}
                    className="sr-only"
                  />
                  <bdi>{option[locale]}</bdi>
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute end-3 -top-3 grid size-8 place-items-center rounded-full bg-[#b9a5ff] text-[#120c2b]"
                    >
                      <CheckIcon className="size-5" />
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>

        {failed && (
          <p role="alert" className="text-[#ffb49f]">
            {t.sendFailed}
          </p>
        )}
        <Button
          fullWidth
          className="max-w-[836px]"
          disabled={!choice}
          loading={sending}
          onClick={() => void next()}
        >
          {t.check}
        </Button>
      </main>
    </>
  );
}
