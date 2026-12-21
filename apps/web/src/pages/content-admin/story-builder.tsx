import { AlertBanner, Button, Skeleton, buttonClasses } from "@tibyan/ui";
import { type Level } from "@/features/content-admin/content-list";
import { type RefObject, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  EMPTY_STORY,
  NO_STORY_IDS,
  STORY_STEPS,
  type StoryForm,
  type StoryIds,
  type StoryMissing,
  type StoryStep,
  gapSteps,
  nextStep,
  previousStep,
  saveStory,
  sendStory,
  storyDraftProblems,
  storyGaps,
} from "@/features/content-admin/add-story";
import { takeBack } from "@/features/content-admin/add-content";
import { type OpenedStory } from "@/features/content-admin/continue-draft";
import { type CalendarDay } from "@/features/sessions/weekly-time";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { StoryStepFour, StoryStepTwo } from "./story-challenge";
import { StoryPreview } from "./story-preview";
import { StoryStepOne, StoryStepThree, StoryStepper } from "./story-form";
import {
  STORY_WORDS,
  mirrored,
  onSide,
  useOneLanguage,
} from "@/features/content-admin/one-language";
import { useVideo } from "./use-video";
import { VideoCard } from "./video-card";

// The story's five steps, shared by Add content · Story (576-235676) and Building a Story
// (233-243391): the step bar, the open step, and Back and Next under it. Every step change keeps
// the story as a draft first (Ola's "autosaved"); the page shows when and the Save draft button.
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
  level: Level = EMPTY_STORY.level,
) {
  const { locale } = useI18n();
  const [form, setForm] = useState<StoryForm>(start?.form ?? { ...EMPTY_STORY, level });
  const language = useOneLanguage(locale, STORY_WORDS, form, setForm);
  // The steps name a problem once (in English), and show it on the side that must be written
  const draftProblems = (now: StoryForm, at: StoryStep) =>
    storyDraftProblems(language.one ? mirrored(now, STORY_WORDS, locale) : now, at);
  const [step, setStep] = useState<StoryStep>("story");
  // The furthest step opened: the steps before it get Ola's green tick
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

  function change(patch: Partial<StoryForm>) {
    const next = { ...form, ...patch };
    setForm(next);
    // A fixed field loses its error at once; the others wait for the next press
    if (shown.length > 0) setShown(draftProblems(next, step).filter((key) => shown.includes(key)));
  }

  /** Takes the story and its missions back from the reviewer; false when it could not be. */
  async function reopened(token: string) {
    if (!waiting || !ids.story) return true;
    const back = await takeBack(token, ids.story);
    if (back.ok) setWaiting(false);
    return back.ok;
  }

  // The video belongs to a saved story: save the draft first
  const media = useVideo(
    ids.story,
    async () => {
      const session = getSession();
      if (session.status !== "signed-in") return { error: "uploadFailed" };
      if (ids.story) {
        return (await reopened(session.token)) ? { id: ids.story } : { error: "uploadFailed" };
      }
      if (draftProblems(form, "story").length > 0) return { error: "needsTitle" };
      const whole = await language.complete(session.token, form);
      if (!whole.ok) return { error: whole.both ? "needsTitle" : "uploadFailed" };
      const saved = await saveStory(session.token, whole.form, "story", ids);
      if (!saved.ok || !saved.data.ids.story) return { error: "uploadFailed" };
      setIds(saved.data.ids);
      setSavedAt(saved.data.savedAt);
      return { id: saved.data.ids.story };
    },
    start?.video,
  );

  function open(next: StoryStep) {
    setStep(next);
    setReached((now) => Math.max(now, STORY_STEPS.indexOf(next)));
    top.current?.scrollIntoView({ block: "start" });
  }

  /** Keeps the story as a draft at this step, then opens `next`. The saved ids, or null. */
  async function keep(next: StoryStep = step, sending = false): Promise<StoryIds | null> {
    // Reading the steps of a story in review changes nothing, so it stays with the reviewer
    if (waiting && !sending && form === start?.form && next !== step) {
      open(next);
      return ids;
    }
    // Going back to the story keeps only the story, so a half-written mission does not hold it up
    const at = next === "story" ? "story" : step;
    const problems = draftProblems(form, at);
    setShown(problems);
    setFailed(false);
    if (problems.length > 0) {
      top.current?.scrollIntoView({ block: "start" });
      return null;
    }
    const session = getSession();
    if (session.status !== "signed-in") return null;
    setSaving(true);
    const whole = await language.complete(session.token, form);
    if (!whole.ok) {
      setSaving(false);
      setFailed(!whole.both);
      top.current?.scrollIntoView({ block: "start" });
      return null;
    }
    // Only now, so a failed translation leaves it in review
    if (!(await reopened(session.token))) {
      setSaving(false);
      setFailed(true);
      return null;
    }
    const saved = await saveStory(session.token, whole.form, at, ids);
    setSaving(false);
    if (!saved.ok) {
      setFailed(true);
      return null;
    }
    setIds(saved.data.ids);
    setSavedAt(saved.data.savedAt);
    if (next !== step) open(next);
    return saved.data.ids;
  }

  const save = async (next: StoryStep = step) => (await keep(next)) !== null;

  /** Ola's Send to review: only from a Preview with nothing missing. True once it was sent. */
  const gaps = language
    .check(form, storyGaps)
    // One list of names for the side that shows: "the story title"
    .map((gap) => (language.one ? (onSide([gap], "en")[0] ?? gap) : gap));
  const canSend = step === "preview" && gaps.length === 0 && sentAt === null;
  async function send(): Promise<boolean> {
    if (!canSend) return false;
    const kept = await keep(step, true);
    const session = getSession();
    if (!kept?.story || session.status !== "signed-in") return false;
    setRefused(false);
    setSending(true);
    const sent = await sendStory(session.token, kept.story);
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
    save,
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
  const { form, gaps, change, step, shown, saving, media, save, reached, sentAt, refused } =
    builder;
  const next = nextStep(step);
  const back = previousStep(step);

  async function finishLater() {
    if (await save()) void navigate(`/${locale}/admin/content`);
  }

  return (
    <>
      {builder.waiting && (
        <AlertBanner tone="info">{dict.contentAdmin.add.waitingNote}</AlertBanner>
      )}
      <StoryStepper
        step={step}
        done={STORY_STEPS.slice(0, reached)}
        // The Preview marks the steps that still miss something (233-244015)
        problems={step === "preview" ? gapSteps(gaps) : []}
        // A story sent to review is not changed here any more
        onStep={sentAt ? undefined : (to) => void save(to)}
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
            <Button variant="ghost" disabled={saving} onClick={() => void save(back)}>
              {s.back}
            </Button>
          )}
          {next ? (
            <Button
              className="ms-auto"
              disabled={saving}
              aria-busy={saving}
              onClick={() => void save(next)}
            >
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
