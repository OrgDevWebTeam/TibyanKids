import { TextField } from "@tibyan/ui";
import { type ReactNode } from "react";
import { COMPETENCIES, type Competency } from "@/features/content/utils/add-content";
import {
  STORY_STEPS,
  type SecondMission,
  type StoryForm,
  type StoryMission,
  type StoryMissing,
  type StoryStep,
  type StoryTask,
} from "@/features/content/utils/add-story";
import { CheckIcon, CircleXIcon, GlobeIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { type CalendarDay } from "@/shared/utils/weekly-time";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { FormSelect, Switch } from "./form-parts";
import { AgeChips, LevelChips, ToggleChips } from "./form-choices";
import { DateField } from "./form-dates";
import { Sides } from "./form-languages";
import { CARD, CardHeading, SUBTITLE } from "./planet-form-look";

// The story's steps (tibyan v2, "content admin" · Add content · Story, 576-235676, and Building a
// Story, 233-243391): the step bar, step 1 (the story's title, its planet and its video) and step 3
// (the story's optional task, and a second one). Steps 2 and 4 are in story-challenge.tsx, the
// Preview in story-preview.tsx.

/** The lavender panel inside a card (Ola's "Story mission", "Second mission", "Story planet"). */
export const PANEL = "flex flex-col gap-4 rounded-card bg-secondary/40 p-3.5";

/**
 * Ola's step bar: done steps get a green tick, steps still missing something a red mark, the open
 * one a lavender cell. On phones only the open step shows, with a bar for each step (574-229117).
 */
export function StoryStepper({
  step,
  done,
  problems = [],
  onStep,
}: {
  step: StoryStep;
  done: readonly StoryStep[];
  problems?: readonly StoryStep[];
  /** Left out once the story is sent to review: the steps can no longer be opened. */
  onStep?: (step: StoryStep) => void;
}) {
  const { dict, locale } = useI18n();
  const s = dict.contentAdmin.add.story;
  return (
    <nav aria-label={s.stepsLabel} className={`${CARD} gap-3! p-2! md:p-2!`}>
      <ol className="flex flex-col md:grid md:grid-cols-5 md:gap-2">
        {STORY_STEPS.map((item, index) => {
          const current = item === step;
          const problem = problems.includes(item) && !current;
          const finished = done.includes(item) && !current && !problem;
          const number = formatNumber(locale, index + 1);
          const body = (
            <>
              <span
                aria-hidden="true"
                className={`grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-bold ${
                  problem
                    ? "bg-danger-fill text-on-fill"
                    : finished
                      ? "bg-success-fill text-on-fill"
                      : current
                        ? "bg-primary text-on-primary"
                        : "border border-control text-ink"
                }`}
              >
                {problem ? (
                  <CircleXIcon className="size-4" />
                ) : finished ? (
                  <CheckIcon className="size-4" />
                ) : (
                  number
                )}
              </span>
              <span className="flex flex-col text-start">
                <span className="text-[13px] leading-5 font-medium text-ink-muted">
                  {s.step.replace("{n}", number)}
                </span>
                <span className="text-[13px] leading-5 font-bold text-ink">{s.steps[item]}</span>
              </span>
              {finished && <span className="sr-only">{s.stepDone}</span>}
              {problem && <span className="sr-only">{s.stepMissing}</span>}
            </>
          );
          const cell = `flex min-h-14 w-full items-center gap-3 rounded-xl px-3 ${current ? "bg-secondary" : ""}`;
          return (
            <li key={item} className={current ? "" : "max-md:hidden"}>
              {!current && onStep ? (
                <button
                  type="button"
                  onClick={() => onStep(item)}
                  className={`${cell} hover:bg-secondary/50 ${FOCUS_RING}`}
                >
                  {body}
                </button>
              ) : (
                <div aria-current={current ? "step" : undefined} className={cell}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div aria-hidden="true" className="flex gap-1.5 px-1 pb-1 md:hidden">
        {STORY_STEPS.map((item) => (
          <span
            key={item}
            className={`h-1 flex-1 rounded-full ${
              item === step || done.includes(item) ? "bg-primary" : "bg-surface-muted"
            }`}
          />
        ))}
      </div>
    </nav>
  );
}

type Props = {
  form: StoryForm;
  set: (patch: Partial<StoryForm>) => void;
  shown: readonly StoryMissing[];
};

/** Step 1: the story's title in both languages and the Story planet. The page adds the video. */
export function StoryStepOne({ form, set, shown, video }: Props & { video: ReactNode }) {
  const { dict } = useI18n();
  const t = dict.contentAdmin.add;
  const s = t.story;
  return (
    <section className={CARD} aria-labelledby="story-step">
      <CardHeading id="story-step" title={s.storyHeading} sub={s.storySub} />
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 leading-6 font-bold text-ink">{s.storyTitle}</legend>
        <Sides>
          {(lang, side) => (
            <TextField
              id={`story-title-${lang}`}
              label={t.panels[lang].title}
              value={lang === "en" ? form.title : form.arabicTitle}
              dir={lang === "ar" ? "rtl" : "ltr"}
              maxLength={200}
              onChange={(event) =>
                set(
                  lang === "en"
                    ? { title: event.target.value }
                    : { arabicTitle: event.target.value },
                )
              }
              hint={t.panels[lang].storyTitleHint}
              error={side.error && shown.includes("title") ? s.titleError : undefined}
              className="min-h-16!"
            />
          )}
        </Sides>
      </fieldset>
      {/* The story's own task is for the same children */}
      <AgeChips
        chosen={form.ages}
        onChange={(ages) => set({ ages })}
        hint={s.ageHint}
        error={shown.includes("ages") ? t.who.error : undefined}
      />
      <LevelChips
        chosen={form.levels}
        onChange={(levels) => set({ levels })}
        hint={s.levelHint}
        error={shown.includes("levels") ? s.levelError : undefined}
      />
      <div className="flex items-center gap-3 rounded-card bg-secondary/40 p-3.5">
        <GlobeIcon className="size-5 shrink-0 text-primary" />
        <div className="flex flex-col">
          <p className="text-[13px] leading-5 font-bold text-ink">{s.planetTitle}</p>
          <p className={SUBTITLE}>{s.planetSub}</p>
        </div>
      </div>
      {video}
    </section>
  );
}

/** Step 3: the story's optional task, and with it Ola's second one with its planet and day. */
export function StoryStepThree({ form, set, shown, today }: Props & { today: CalendarDay }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const s = t.story;
  const setMission = (patch: Partial<StoryTask>) => set({ mission: { ...form.mission, ...patch } });
  const setSecond = (patch: Partial<SecondMission>) =>
    set({ second: { ...form.second, ...patch } });

  return (
    <section className={CARD} aria-labelledby="story-step">
      <CardHeading id="story-step" title={s.missionHeading} sub={s.missionSub} />

      <div className={PANEL}>
        <CardHeading id="story-mission" title={s.storyMission} sub={s.storyMissionSub} small />
        <Switch label={s.addTask} checked={form.mission.on} onChange={(on) => setMission({ on })} />
        {form.mission.on && (
          <>
            <MissionFields
              id="story-mission"
              mission={form.mission}
              onChange={setMission}
              titleError={shown.includes("missionTitle") ? s.missionTitleError : undefined}
            />
            <Competencies
              chosen={form.mission.competencies}
              onChange={(competencies) => setMission({ competencies })}
            />
            <p className={SUBTITLE}>{s.taskNeedsOutcomes}</p>
          </>
        )}
      </div>

      {form.mission.on && (
        <div className={PANEL}>
          <CardHeading id="story-second" title={s.second} sub={s.secondSub} small />
          <Switch
            label={s.addSecond}
            checked={form.second.on}
            onChange={(on) => setSecond({ on })}
          />
          {form.second.on && (
            <>
              <MissionFields
                id="story-second"
                mission={form.second}
                onChange={setSecond}
                titleError={shown.includes("secondTitle") ? s.secondTitleError : undefined}
              />
              <AgeChips
                chosen={form.second.ages}
                onChange={(ages) => setSecond({ ages })}
                error={shown.includes("secondAges") ? t.who.error : undefined}
              />
              <div className="grid gap-4 md:grid-cols-2">
                <FormSelect
                  label={t.planet}
                  placeholder={t.planetPlaceholder}
                  value={form.second.planet}
                  options={COMPETENCIES.map((value) => ({
                    value,
                    label: dict.contentAdmin.content.pillars[value],
                  }))}
                  onChange={(planet) => setSecond({ planet })}
                  hint={s.secondPlanetHint}
                  error={shown.includes("secondPlanet") ? s.secondPlanetError : undefined}
                />
              </div>
              <Competencies
                chosen={form.second.competencies}
                onChange={(competencies) => setSecond({ competencies })}
              />
              <DateField
                locale={locale}
                label={t.dayDate}
                value={form.second.date}
                today={today}
                onChange={(date) => setSecond({ date })}
                hint={t.dayHint}
                labels={t}
              />
            </>
          )}
        </div>
      )}
    </section>
  );
}

/** A mission's title and what the child does, in both languages. */
export function MissionFields({
  id,
  mission,
  onChange,
  titleError,
  hints = true,
}: {
  id: string;
  mission: StoryMission;
  onChange: (patch: Partial<StoryMission>) => void;
  titleError?: string;
  /** "Read aloud to the child…" under what the child does: the Content editor has none. */
  hints?: boolean;
}) {
  const { dict } = useI18n();
  const panels = dict.contentAdmin.add.panels;
  return (
    <Sides>
      {(lang, side) => {
        const en = lang === "en";
        const dir = en ? "ltr" : "rtl";
        return (
          <>
            <TextField
              id={`${id}-title-${lang}`}
              label={panels[lang].missionTitle}
              value={en ? mission.title : mission.arabicTitle}
              dir={dir}
              maxLength={200}
              onChange={(event) =>
                onChange(en ? { title: event.target.value } : { arabicTitle: event.target.value })
              }
              error={side.error ? titleError : undefined}
              className="min-h-16!"
            />
            <TextField
              id={`${id}-does-${lang}`}
              label={panels[lang].does}
              value={en ? mission.does : mission.arabicDoes}
              dir={dir}
              maxLength={500}
              onChange={(event) =>
                onChange(en ? { does: event.target.value } : { arabicDoes: event.target.value })
              }
              hint={hints ? panels[lang].taskHint : undefined}
              className="min-h-16!"
            />
          </>
        );
      }}
    </Sides>
  );
}

/** "Competency · choose one or more": chips that can each be on or off. */
export function Competencies({
  chosen,
  onChange,
}: {
  chosen: readonly Competency[];
  onChange: (next: Competency[]) => void;
}) {
  const { dict } = useI18n();
  return (
    <ToggleChips
      legend={dict.contentAdmin.add.competencies}
      options={COMPETENCIES.map((value) => ({
        value,
        label: dict.contentAdmin.content.pillars[value],
      }))}
      chosen={chosen}
      onChange={onChange}
    />
  );
}
