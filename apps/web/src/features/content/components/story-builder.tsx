import { AlertBanner, Button, Skeleton, buttonClasses } from "@tibyan/ui";
import { type Level } from "@/features/content/utils/content-list";
import { type RefObject, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  EMPTY_STORY,
  GAP_STEP,
  STORY_STEPS,
  type StoryForm,
  type StoryMissing,
  type StoryStep,
  type StoryVideo,
  gapSteps,
  nextStep,
  previousStep,
  storyDraftProblems,
  storyGaps,
} from "@/features/content/utils/add-story";
import { NO_STORY_IDS, type StoryIds } from "@/features/content/utils/story-body";
import { saveStory, sendStory } from "@/features/content/utils/story-saving";
import { takeBack } from "@/features/content/utils/add-content";
import { type OpenedStory } from "@/features/content/utils/continue-draft";
import { type CalendarDay } from "@/shared/utils/weekly-time";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { StoryStepFour, StoryStepTwo } from "./story-challenge";
import { StoryPreview } from "./story-preview";
import { StoryStepOne, StoryStepThree, StoryStepper } from "./story-form";
import {
  STORY_WORDS,
  mirrored,
  onSide,
  useOneLanguage,
} from "@/features/content/utils/one-language";
import { useVideo } from "@/features/content/hooks/use-video";
import { VideoCard } from "./video-card";

// The story's five steps, shared by Add content · Story (576-235676) and Building a Story
// (233-243391): the step bar, the open step, and Back and Next under it. The author moves between the
// steps freely, with nothing filled in, and every step change keeps the story as a draft once it has a
// title (Ola's "autosaved"); the page shows when and the Save draft button.
// Once the Preview finds nothing missing, "Send to review" sends the story with its missions
// (233-244079), and the page shows it sent (436-167157).

export type StoryBuilder = ReturnType<typeof useStoryBuilder>;

/**
 * The story being built, and saving it step by step. `top` is scrolled to on each new step.
 * `start` is a saved draft (Drafts' Continue editing) to go on with.
 */
export function useStoryBuilder(
  top: RefObject<HTMLElement | null>,
  start: OpenedStory | null = null,
  /** The level a new story is for. */
  level?: Level,
) {
  const { locale } = useI18n();
  const [form, setForm] = useState<StoryForm>(
    start?.form ?? { ...EMPTY_STORY, levels: level ? [level] : EMPTY_STORY.levels },
  );
  const language = useOneLanguage(locale, STORY_WORDS, form, setForm);
  // The steps name a problem once (in English), and show it on the side that must be written
  const draftProblems = (now: StoryForm) =>
    storyDraftProblems(language.one ? mirrored(now, STORY_WORDS, locale) : now);
  const [step, setStep] = useState<StoryStep>("story");
  // The furthest step opened: the complete steps before it get Ola's green tick
  const [reached, setReached] = useState(start?.ids.mission ? 4 : start?.ids.story ? 1 : 0);
  const [sentAt, setSentAt] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState(false);
  const [ids, setIds] = useState<StoryIds>(start?.ids ?? NO_STORY_IDS);
  const [shown, setShown] = useState<StoryMissing[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(start?.savedAt ?? null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // What waits for the reviewer is taken back with the first change that is saved
  const [waiting, setWaiting] = useState(start?.waiting ?? false);

  // Moving never waits for a save, so saves can overlap: they run one after the other, each with what
  // the one before it left
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef({ ids, waiting });
  /** The form as it was last kept whole: with no change since, there is nothing to save. */
  const kept = useRef(form);

  function inTurn<Result>(job: () => Promise<Result>): Promise<Result> {
    const next = queue.current.then(job);
    queue.current = next.catch(() => undefined);
    return next;
  }

  function change(patch: Partial<StoryForm>) {
    const next = { ...form, ...patch };
    setForm(next);
    // A fixed field loses its error at once; the others wait for the next press
    if (shown.length > 0) setShown(draftProblems(next).filter((key) => shown.includes(key)));
  }

  /** Takes the story and its missions back from the reviewer; false when it could not be. */
  async function reopened(token: string) {
    const { ids: now, waiting: inReview } = latest.current;
    if (!inReview || !now.story) return true;
    const back = await takeBack(token, now.story);
    if (back.ok) {
      latest.current.waiting = false;
      setWaiting(false);
    }
    return back.ok;
  }

  /** Keeps all that can be kept of the story as a draft: the saved ids, or why it was not. */
  async function store(now: StoryForm): Promise<StoryIds | "failed" | "both"> {
    const session = getSession();
    if (session.status !== "signed-in") return "failed";
    const whole = await language.complete(session.token, now);
    if (!whole.ok) return whole.both ? "both" : "failed";
    // Only now, so a failed translation leaves it in review
    if (!(await reopened(session.token))) return "failed";
    const saved = await saveStory(session.token, whole.form, latest.current.ids);
    if (!saved.ok) return "failed";
    latest.current.ids = saved.data.ids;
    setIds(saved.data.ids);
    setSavedAt(saved.data.savedAt);
    if (draftProblems(now).length === 0) kept.current = now;
    return saved.data.ids;
  }

  const keep = (now: StoryForm) =>
    inTurn(async () => {
      setSaving(true);
      setFailed(false);
      const result = await store(now);
      setSaving(false);
      if (typeof result !== "string") return result;
      setFailed(result === "failed");
      return null;
    });

  // The video belongs to a saved story: save the draft first
  const media = useVideo(
    ids.story,
    () =>
      inTurn(async () => {
        const session = getSession();
        if (session.status !== "signed-in") return { error: "uploadFailed" } as const;
        const saved = latest.current.ids.story;
        if (saved) {
          return (await reopened(session.token))
            ? { id: saved }
            : ({ error: "uploadFailed" } as const);
        }
        if (draftProblems(form).includes("title")) return { error: "needsTitle" } as const;
        const result = await store(form);
        if (result === "both") return { error: "needsTitle" } as const;
        if (result === "failed" || !result.story) return { error: "uploadFailed" } as const;
        return { id: result.story };
      }),
    start?.video,
  );

  function open(next: StoryStep) {
    setStep(next);
    setReached((now) => Math.max(now, STORY_STEPS.indexOf(next)));
    top.current?.scrollIntoView({ block: "start" });
  }

  /**
   * Opens another step. Nothing has to be filled in: what is written is kept on the way when it can
   * be, which takes a title, and the Preview lists what is missing.
   */
  function go(next: StoryStep) {
    if (next === step) return;
    setShown([]);
    open(next);
    if (form === kept.current || draftProblems(form).includes("title")) return;
    void keep(form);
  }

  /** Save draft: true once all of it is kept; otherwise the step that must be fixed first opens. */
  async function save(): Promise<boolean> {
    const problems = draftProblems(form);
    setShown(problems);
    const [first] = problems;
    if (first) open(GAP_STEP[first]);
    // With no title there is nothing to keep it under
    if (problems.includes("title")) return false;
    return (await keep(form)) !== null && problems.length === 0;
  }

  /** Finish later: at once when nothing was written since the last save. */
  const finish = () => (form === kept.current ? Promise.resolve(true) : save());

  const { video } = media;
  const videoNow: StoryVideo =
    video.stage === "uploading"
      ? "preparing"
      : video.stage === "empty"
        ? "none"
        : video.video.status === "ready"
          ? "ready"
          : video.video.status === "processing"
            ? "preparing"
            : "none";
  /** Ola's Send to review: only from a Preview with nothing missing. True once it was sent. */
  const gaps = language
    .check(form, (now) => storyGaps(now, videoNow))
    // One list of names for the side that shows: "the story title"
    .map((gap) => (language.one ? (onSide([gap], "en")[0] ?? gap) : gap));
  const canSend = step === "preview" && gaps.length === 0 && sentAt === null;
  async function send(): Promise<boolean> {
    if (!canSend) return false;
    const stored = await keep(form);
    const session = getSession();
    if (!stored?.story || session.status !== "signed-in") return false;
    setRefused(false);
    setSending(true);
    const sent = await sendStory(session.token, stored.story);
    setSending(false);
    if (!sent.ok) {
      // 409: the API still finds something missing; anything else did not reach it
      if (sent.error.status === 409) setRefused(true);
      else setFailed(true);
      return false;
    }
    setSentAt(sent.data.story.submittedAt);
    setReached(STORY_STEPS.length);
    top.current?.scrollIntoView({ block: "start" });
    return true;
  }

  return {
    form,
    language,
    gaps,
    change,
    step,
    ids,
    shown,
    savedAt,
    saving: saving || sending,
    sending,
    failed,
    waiting,
    media,
    go,
    save,
    finish,
    reached,
    canSend,
    send,
    sentAt,
    refused,
  };
}

/** The step bar, the open step, and Back with Next (or Ola's "Finish later" on the Preview). */
export function StorySteps({ builder, today }: { builder: StoryBuilder; today: CalendarDay }) {
  const { dict, locale } = useI18n();
  const s = dict.contentAdmin.add.story;
  const navigate = useNavigate();
  const { form, gaps, change, step, shown, saving, media, go, finish, reached, sentAt, refused } =
    builder;
  const unfinished = gapSteps(gaps);
  const next = nextStep(step);
  const back = previousStep(step);

  async function finishLater() {
    if (await finish()) void navigate(`/${locale}/admin/content`);
  }

  return (
    <>
      {builder.waiting && (
        <AlertBanner tone="info">{dict.contentAdmin.add.waitingNote}</AlertBanner>
      )}
      <StoryStepper
        step={step}
        done={STORY_STEPS.slice(0, reached).filter((item) => !unfinished.includes(item))}
        // The Preview marks the steps that still miss something (233-244015)
        problems={step === "preview" ? unfinished : []}
        // A story sent to review is not changed here any more
        onStep={sentAt ? undefined : go}
      />
      {step === "story" && (
        <StoryStepOne
          form={form}
          set={change}
          shown={shown}
          video={
            <VideoCard
              state={media.video}
              error={media.videoError}
              onPick={(file) => void media.pick(file)}
              onLength={media.onLength}
              onWatch={media.watch}
              title={s.video}
              dropText={s.drop}
              inside
            />
          }
        />
      )}
      {step === "challenge" && <StoryStepTwo form={form} set={change} shown={shown} />}
      {step === "mission" && (
        <StoryStepThree form={form} set={change} shown={shown} today={today} />
      )}
      {step === "outcomes" && <StoryStepFour form={form} set={change} />}
      {step === "preview" && (
        <StoryPreview form={form} video={media.video} gaps={gaps} sent={sentAt !== null} />
      )}
      {refused && step === "preview" && (
        <AlertBanner tone="danger" title={s.preview.cantSend}>
          {s.preview.refused}
        </AlertBanner>
      )}
      {sentAt ? (
        <div className="flex">
          <Link
            to={`/${locale}/admin/in-review`}
            className={`ms-auto ${buttonClasses("secondary")}`}
          >
            {s.openInReview}
          </Link>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          {back && (
            <Button variant="ghost" onClick={() => go(back)}>
              {s.back}
            </Button>
          )}
          {next ? (
            <Button className="ms-auto" onClick={() => go(next)}>
              {s.next.replace("{step}", s.steps[next])}
            </Button>
          ) : (
            <Button
              variant="secondary"
              className="ms-auto"
              disabled={saving}
              aria-busy={saving}
              onClick={() => void finishLater()}
            >
              {s.finishLater}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

/** A saved story opening (233-247282): the step bar, and the step's card in grey lines. */
export function StoryStepsLoading() {
  const { dict } = useI18n();
  const s = dict.contentAdmin.add.story;
  const line = "h-3 rounded-full";
  return (
    <>
      <StoryStepper step="story" done={[]} onStep={() => undefined} />
      <section
        aria-busy="true"
        aria-label={s.steps.story}
        className="flex flex-col gap-6 rounded-card bg-surface p-4 md:p-6"
      >
        {[0, 1].map((group) => (
          <div key={group} className="flex flex-col gap-2">
            <Skeleton className={`${line} w-2/3 md:w-[240px]`} />
            <Skeleton className={`${line} w-2/3 md:w-[240px]`} />
            <Skeleton className={`${line} w-1/2 md:w-[180px]`} />
          </div>
        ))}
        <div className="flex flex-col gap-3 rounded-2xl border border-line p-4">
          <Skeleton className="h-24 w-full rounded-xl md:w-[190px]" />
          <Skeleton className={`${line} w-1/2 md:w-[150px]`} />
          <Skeleton className={`${line} w-1/3 md:w-[90px]`} />
        </div>
      </section>
    </>
  );
}
