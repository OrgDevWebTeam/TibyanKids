import { Button } from "@tibyan/ui";
import { type RefObject, useState } from "react";
import { useNavigate } from "react-router";
import {
  EMPTY_STORY,
  NO_STORY_IDS,
  type StoryForm,
  type StoryIds,
  type StoryMissing,
  type StoryStep,
  gapSteps,
  nextStep,
  previousStep,
  saveStory,
  storyDraftProblems,
  storyGaps,
} from "@/features/content-admin/add-story";
import { type CalendarDay } from "@/features/sessions/weekly-time";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { StoryPreview } from "./story-preview";
import { StoryStepOne, StoryStepThree, StoryStepper } from "./story-form";
import { useVideo } from "./use-video";
import { VideoCard } from "./video-card";

// The story's five steps, shared by Add content · Story (576-235676) and Building a Story
// (233-243391): the step bar, the open step, and Back and Next under it. Every step change keeps
// the story as a draft first (Ola's "autosaved"); the page shows when and the Save draft button.

export type StoryBuilder = ReturnType<typeof useStoryBuilder>;

/** The story being built, and saving it step by step. `top` is scrolled to on each new step. */
export function useStoryBuilder(top: RefObject<HTMLElement | null>) {
  const [form, setForm] = useState<StoryForm>(EMPTY_STORY);
  const [step, setStep] = useState<StoryStep>("story");
  const [ids, setIds] = useState<StoryIds>(NO_STORY_IDS);
  const [shown, setShown] = useState<StoryMissing[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  function change(patch: Partial<StoryForm>) {
    const next = { ...form, ...patch };
    setForm(next);
    // A fixed field loses its error at once; the others wait for the next press
    if (shown.length > 0)
      setShown(storyDraftProblems(next, step).filter((key) => shown.includes(key)));
  }

  // The video belongs to a saved story: save the draft first
  const media = useVideo(ids.story, async () => {
    if (ids.story) return { id: ids.story };
    const session = getSession();
    if (session.status !== "signed-in") return { error: "uploadFailed" };
    if (storyDraftProblems(form, "story").length > 0) return { error: "needsTitle" };
    const saved = await saveStory(session.token, form, "story", ids);
    if (!saved.ok || !saved.data.ids.story) return { error: "uploadFailed" };
    setIds(saved.data.ids);
    setSavedAt(saved.data.savedAt);
    return { id: saved.data.ids.story };
  });

  /** Keeps the story as a draft at this step, then opens `next`. False when it was not kept. */
  async function save(next: StoryStep = step): Promise<boolean> {
    // Going back to the story keeps only the story, so a half-written mission does not hold it up
    const at = next === "story" ? "story" : step;
    const problems = storyDraftProblems(form, at);
    setShown(problems);
    setFailed(false);
    if (problems.length > 0) {
      top.current?.scrollIntoView({ block: "start" });
      return false;
    }
    const session = getSession();
    if (session.status !== "signed-in") return false;
    setSaving(true);
    const saved = await saveStory(session.token, form, at, ids);
    setSaving(false);
    if (!saved.ok) {
      setFailed(true);
      return false;
    }
    setIds(saved.data.ids);
    setSavedAt(saved.data.savedAt);
    if (next !== step) {
      setStep(next);
      top.current?.scrollIntoView({ block: "start" });
    }
    return true;
  }

  return { form, change, step, ids, shown, savedAt, saving, failed, media, save };
}

/** The step bar, the open step, and Back with Next (or Ola's "Finish later" on the Preview). */
export function StorySteps({ builder, today }: { builder: StoryBuilder; today: CalendarDay }) {
  const { dict, locale } = useI18n();
  const s = dict.contentAdmin.add.story;
  const navigate = useNavigate();
  const { form, change, step, ids, shown, saving, media, save } = builder;
  const gaps = storyGaps(form);
  const next = nextStep(step);
  const back = previousStep(step);

  async function finishLater() {
    if (await save()) void navigate(`/${locale}/admin/content`);
  }

  return (
    <>
      <StoryStepper
        step={step}
        done={ids.mission ? ["story", "mission"] : ids.story ? ["story"] : []}
        // The Preview marks the steps that still miss something (233-244015)
        problems={step === "preview" ? gapSteps(gaps) : []}
        onStep={(to) => void save(to)}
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
              title={s.video}
              dropText={s.drop}
              inside
            />
          }
        />
      )}
      {step === "mission" && (
        <StoryStepThree form={form} set={change} shown={shown} today={today} />
      )}
      {step === "preview" && <StoryPreview form={form} video={media.video} gaps={gaps} />}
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
    </>
  );
}
