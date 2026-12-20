import { TextField } from "@tibyan/ui";
import { COMPETENCIES } from "@/features/content-admin/add-content";
import {
  MAX_CHOICES,
  MAX_OUTCOMES,
  type StoryChallenge,
  type StoryForm,
  type StoryMissing,
  type StoryOutcome,
  emptyOutcome,
} from "@/features/content-admin/add-story";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { formatNumber } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { ChipChoice, LanguageFrame, Switch, sidesFor } from "./form-parts";
import { CARD, CardHeading, SUBTITLE } from "./planet-form";
import { PANEL } from "./story-form";

// Building a Story's step 2 · Challenge (tibyan v2, "content admin", 233-243934): one optional
// question in English and Arabic with two or three choices and the correct one, and step 4 ·
// Outcomes (233-243885): what the child should learn, each with the competency it counts toward.

type Props = {
  form: StoryForm;
  set: (patch: Partial<StoryForm>) => void;
  shown: readonly StoryMissing[];
};

const LINK = `rounded-sm font-bold text-link underline decoration-2 underline-offset-[3px] ${FOCUS_RING}`;

/** Step 2: "Include a challenge", then the question and its choices in each language. */
export function StoryStepTwo({ form, set, shown }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const s = t.story;
  const challenge = form.challenge;
  const change = (patch: Partial<StoryChallenge>) => set({ challenge: { ...challenge, ...patch } });

  return (
    <section className={CARD} aria-labelledby="story-step">
      <CardHeading id="story-step" title={s.challengeHeading} sub={s.challengeSub} />
      <Switch label={s.includeChallenge} checked={challenge.on} onChange={(on) => change({ on })} />
      {challenge.on && (
        <div className="grid gap-4 md:grid-cols-2">
          {sidesFor(locale).map((lang) => {
            const p = t.panels[lang];
            const en = lang === "en";
            const dir = en ? "ltr" : "rtl";
            return (
              <LanguageFrame key={lang} lang={lang} labels={p}>
                <TextField
                  id={`story-question-${lang}`}
                  label={p.question}
                  value={en ? challenge.question : challenge.arabicQuestion}
                  dir={dir}
                  maxLength={300}
                  onChange={(event) =>
                    change(
                      en
                        ? { question: event.target.value }
                        : { arabicQuestion: event.target.value },
                    )
                  }
                  hint={p.questionHint}
                  error={
                    en && shown.includes("challengeQuestion") ? s.challengeQuestionError : undefined
                  }
                  className="min-h-16!"
                />
                <fieldset className="flex flex-col gap-3">
                  <legend className="mb-3 leading-6 font-bold text-ink">{p.choices}</legend>
                  {challenge.choices.map((choice, place) => {
                    const letter = p.letters[place] ?? "";
                    const correct = challenge.answer === place;
                    return (
                      <div
                        key={place}
                        className={`flex min-h-15 items-center gap-3 rounded-card border-2 p-3 ${
                          correct ? "border-primary bg-secondary/60" : "border-line bg-surface"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`grid size-10 shrink-0 place-items-center rounded-lg leading-6 font-bold text-primary ${correct ? "bg-surface" : "bg-secondary"}`}
                        >
                          {letter}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <input
                            dir={dir}
                            value={en ? choice.text : choice.arabicText}
                            maxLength={120}
                            aria-label={p.choiceLabel.replace("{letter}", letter)}
                            placeholder={p.choiceLabel.replace("{letter}", letter)}
                            onChange={(event) =>
                              change({
                                choices: challenge.choices.map((other, at) =>
                                  at !== place
                                    ? other
                                    : en
                                      ? { ...other, text: event.target.value }
                                      : { ...other, arabicText: event.target.value },
                                ),
                              })
                            }
                            className={`w-full rounded-sm bg-transparent leading-6 font-bold text-ink placeholder:font-medium placeholder:text-ink-muted ${FOCUS_RING}`}
                          />
                          {correct && (
                            <span className="text-[13px] leading-5 font-medium text-ink-muted">
                              {p.correct}
                            </span>
                          )}
                        </span>
                        <input
                          type="radio"
                          name={`story-answer-${lang}`}
                          checked={correct}
                          aria-label={`${p.correct}: ${letter}`}
                          onChange={() => change({ answer: place })}
                          className="size-6 shrink-0 accent-primary"
                        />
                      </div>
                    );
                  })}
                  {en && shown.includes("challengeChoices") && (
                    <p role="alert" className="text-[13px] leading-5 font-medium text-danger">
                      {s.challengeChoicesError}
                    </p>
                  )}
                  {challenge.choices.length < MAX_CHOICES && (
                    <p className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        className={LINK}
                        onClick={() =>
                          change({
                            choices: [...challenge.choices, { text: "", arabicText: "" }],
                          })
                        }
                      >
                        {p.addChoice}
                      </button>
                      <span className={SUBTITLE}>{p.upToChoices}</span>
                    </p>
                  )}
                </fieldset>
              </LanguageFrame>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Step 4: each outcome in its lavender panel with its competency, then "+ Add outcome". */
export function StoryStepFour({ form, set }: Omit<Props, "shown">) {
  const { dict, locale } = useI18n();
  const s = dict.contentAdmin.add.story;
  const pillars = dict.contentAdmin.content.pillars;
  const change = (place: number, patch: Partial<StoryOutcome>) =>
    set({
      outcomes: form.outcomes.map((outcome, at) =>
        at === place ? { ...outcome, ...patch } : outcome,
      ),
    });

  return (
    <section className={CARD} aria-labelledby="story-step">
      <CardHeading id="story-step" title={s.outcomesHeading} sub={s.outcomesSub} />
      {form.outcomes.map((outcome, place) => {
        const name = s.outcome.replace("{n}", formatNumber(locale, place + 1));
        return (
          <div key={place} className={PANEL}>
            <TextField
              id={`story-outcome-${place}`}
              label={name}
              value={outcome.text}
              maxLength={200}
              onChange={(event) => change(place, { text: event.target.value })}
              hint={s.outcomeHint}
              className="min-h-16!"
            />
            <div className="flex flex-col gap-2">
              <ChipChoice
                legend={s.competency}
                name={`story-outcome-${place}-competency`}
                options={COMPETENCIES.map((value) => ({ value, label: pillars[value] }))}
                value={outcome.competency}
                onChange={(competency) => change(place, { competency })}
              />
              {outcome.competency && (
                <p className={SUBTITLE}>
                  {s.countsToward.replace("{competency}", pillars[outcome.competency])}
                </p>
              )}
            </div>
          </div>
        );
      })}
      {form.outcomes.length < MAX_OUTCOMES && (
        <p>
          <button
            type="button"
            className={LINK}
            onClick={() => set({ outcomes: [...form.outcomes, emptyOutcome()] })}
          >
            {s.addOutcome}
          </button>
        </p>
      )}
    </section>
  );
}
