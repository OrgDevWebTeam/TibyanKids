import { Button, TextField } from "@tibyan/ui";
import { useRef, useState } from "react";
import {
  MOST_QUESTIONS,
  type PlanetForm,
  inOrder,
  newQuestion,
  questionBlank,
} from "@/features/content/utils/add-planet";
import { PlusIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { Switch } from "./form-parts";
import { Sides } from "./form-languages";
import { CARD, CardHeading, SUBTITLE } from "./planet-form-look";
import { Challenges, clock } from "./planet-questions";
import { type useVideo } from "@/features/content/hooks/use-video";
import { VideoCard } from "./video-card";

// What a Faith or Manners lesson has after its card, in every form that writes one: the video, the
// questions at a moment of the video or after it, and the mission at the end. All three are optional.

type Props = {
  form: PlanetForm;
  set: (patch: Partial<PlanetForm>) => void;
  shown: readonly string[];
  media: ReturnType<typeof useVideo>;
  /** A new video was saved. */
  onVideo: () => void;
};

/** The lesson's video and questions. */
export function LessonParts({ form, set, shown, media, onVideo }: Props) {
  const player = useRef<HTMLVideoElement>(null);
  /** The second the player is at; null until the author has played or moved it. */
  const [now, setNow] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(form.questions.at(-1)?.key ?? null);
  const { video } = media;
  const length = video.stage === "saved" ? video.video.durationSeconds : null;

  function show(key: number) {
    setOpen(key);
    // Once it is on the page
    window.setTimeout(() => {
      const card = document.getElementById(`question-card-${key}`);
      card?.scrollIntoView({ block: "start", behavior: "smooth" });
      card?.querySelector("input")?.focus({ preventScroll: true });
    });
  }

  /** Stops the video and puts a question at that moment; one still empty is used first. */
  function ask() {
    const element = player.current;
    if (!element) return;
    element.pause();
    const at = Math.round(element.currentTime * 10) / 10;
    const kept = form.keepChallenges ? form.questions : [];
    const blank = kept.find((question) => question.at === null && questionBlank(question));
    const key = blank?.key ?? Math.max(0, ...kept.map((question) => question.key)) + 1;
    const questions = blank
      ? kept.map((question) => (question === blank ? { ...question, at } : question))
      : [...kept, newQuestion(key, at)];
    set({ keepChallenges: true, questions: inOrder(questions) });
    show(key);
  }

  return (
    <>
      <VideoCard
        state={video}
        error={media.videoError}
        onPick={(file) => {
          setNow(null);
          void media.pick(file).then((done) => {
            if (done) onVideo();
          });
        }}
        onLength={media.onLength}
        onWatch={media.watch}
        playerRef={player}
        onTime={setNow}
      >
        {video.stage !== "empty" && (
          <VideoQuestions
            form={form}
            now={now}
            onAsk={ask}
            onOpen={(key, at) => {
              if (player.current) player.current.currentTime = at;
              show(key);
            }}
          />
        )}
      </VideoCard>
      <Challenges
        form={form}
        set={set}
        shown={shown}
        open={open}
        onOpen={setOpen}
        moment={video.stage === "empty" ? null : { now, length }}
      />
      <MissionCard form={form} set={set} shown={shown} />
    </>
  );
}

/** Under the video: "Add a question at 0:42", and the questions already in it by their moment. */
function VideoQuestions({
  form,
  now,
  onAsk,
  onOpen,
}: {
  form: PlanetForm;
  now: number | null;
  onAsk: () => void;
  onOpen: (key: number, at: number) => void;
}) {
  const { dict, locale } = useI18n();
  const v = dict.contentAdmin.add.planetLesson.video;
  const c = dict.contentAdmin.add.planetLesson.challenges;
  const placed = form.keepChallenges
    ? form.questions.flatMap((question, index) =>
        question.at === null ? [] : [{ ...question, at: question.at, number: index + 1 }],
      )
    : [];
  const full = form.keepChallenges && form.questions.length >= MOST_QUESTIONS;
  return (
    <div className="flex flex-col gap-3 rounded-card bg-secondary/40 p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="leading-6 font-bold text-ink">{v.questions}</h3>
          <p className={SUBTITLE}>{now === null ? v.playFirst : v.pauseHint}</p>
        </div>
        <Button
          variant="secondary"
          disabled={now === null || full}
          onClick={onAsk}
          className="shrink-0 gap-2"
        >
          <PlusIcon className="size-5 shrink-0" />
          {now === null ? v.askHere : v.askAt.replace("{time}", clock(now))}
        </Button>
      </div>
      {placed.length > 0 && (
        <ol className="flex flex-wrap gap-2">
          {placed.map(({ key, at, number, prompt }) => (
            <li key={key} className="max-w-full min-w-0">
              <button
                type="button"
                onClick={() => onOpen(key, at)}
                className={`flex min-h-11 max-w-full items-center gap-2 rounded-full border border-line bg-surface px-3 text-[13px] leading-5 font-medium text-ink hover:border-control-hover ${FOCUS_RING}`}
              >
                <span className="font-bold text-primary tabular-nums">{clock(at)}</span>
                <bdi className="truncate">
                  {prompt[locale].trim() ||
                    prompt.en.trim() ||
                    prompt.ar.trim() ||
                    c.question.replace("{n}", formatNumber(locale, number))}
                </bdi>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Mission · optional: what the child does away from the screen once the lesson is finished. */
function MissionCard({ form, set, shown }: Pick<Props, "form" | "set" | "shown">) {
  const { dict } = useI18n();
  const t = dict.contentAdmin.add;
  const m = t.planetLesson.mission;
  const { mission } = form;
  const change = (patch: Partial<PlanetForm["mission"]>) =>
    set({ mission: { ...mission, ...patch } });
  return (
    <section className={CARD} aria-labelledby="planet-mission">
      <CardHeading id="planet-mission" title={m.title} sub={m.sub} />
      <Switch label={m.add} checked={mission.on} onChange={(on) => change({ on })} />
      {mission.on && (
        <Sides>
          {(lang) => {
            const p = t.panels[lang];
            const dir = lang === "ar" ? "rtl" : "ltr";
            const missing = (part: "Title" | "Does") =>
              shown.includes(`mission${lang === "ar" ? "Arabic" : ""}${part}`);
            return (
              <>
                <TextField
                  id={`lesson-mission-title-${lang}`}
                  label={p.lessonMissionTitle}
                  value={mission.title[lang]}
                  dir={dir}
                  maxLength={200}
                  onChange={(event) =>
                    change({ title: { ...mission.title, [lang]: event.target.value } })
                  }
                  error={missing("Title") ? p.titleError : undefined}
                  className="min-h-16!"
                />
                <TextField
                  id={`lesson-mission-does-${lang}`}
                  label={p.does}
                  value={mission.does[lang]}
                  dir={dir}
                  maxLength={500}
                  onChange={(event) =>
                    change({ does: { ...mission.does, [lang]: event.target.value } })
                  }
                  hint={p.lessonMissionHint}
                  error={missing("Does") ? p.doesError : undefined}
                  className="min-h-16!"
                />
              </>
            );
          }}
        </Sides>
      )}
    </section>
  );
}
