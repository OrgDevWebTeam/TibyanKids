import { AlertBanner, TextField } from "@tibyan/ui";
import { useId } from "react";
import {
  DIFFICULTIES,
  MAX_CHOICES,
  MIN_CHOICES,
  withChoice,
  withoutChoice,
} from "@/features/content/utils/placement-form";
import { PLACEMENT_AGE_BANDS } from "@/features/content/api/placement-items-api";
import { ageLabel } from "@/features/content/utils/content-list";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { FieldNote, Switch, noteOf } from "./form-parts";
import { ChipChoice, ToggleChips } from "./form-choices";
import { CARD } from "./planet-form-look";
import { fill } from "./placement-look";
import { SELECT, type Props } from "./placement-field-props";

/** The code, the ages, the step and how hard it is. */
export function ItemCard({ form, change, errors, isNew }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const e = t.editor;
  const id = useId();
  const difficulties = DIFFICULTIES[form.kind];
  const question = form.kind !== "passage" && form.kind !== "reading_prompt";
  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold text-ink">{t.kinds[form.kind]}</h2>
      <TextField
        id={id + "-code"}
        label={e.code}
        hint={isNew ? e.codeHint : undefined}
        error={errors.code}
        dir="ltr"
        value={form.code}
        // The reading prompt has its one code, and a saved item's code never changes
        disabled={!isNew || form.kind === "reading_prompt"}
        maxLength={40}
        autoCapitalize="characters"
        onChange={(event) => change({ code: event.target.value.toUpperCase() })}
      />
      {question && (
        <ToggleChips
          legend={e.ageBands}
          options={PLACEMENT_AGE_BANDS.map((band) => ({
            value: band,
            label: ageLabel(band, locale),
          }))}
          chosen={form.ageBands}
          onChange={(ageBands) => change({ ageBands })}
          error={errors.ageBands}
        />
      )}
      {form.kind === "arabic_choice" && (
        <ChipChoice
          legend={e.step}
          name={id + "-step"}
          options={(["letters", "words"] as const).map((value) => ({
            value,
            label: t.steps[value],
          }))}
          value={form.step}
          onChange={(step) => change({ step })}
          error={errors.step}
        />
      )}
      {difficulties.length > 1 && (
        <ChipChoice
          legend={e.difficulty}
          name={id + "-difficulty"}
          options={difficulties.map((value) => ({ value, label: t.difficulties[value] }))}
          value={form.difficulty}
          onChange={(difficulty) => change({ difficulty })}
          error={errors.difficulty}
        />
      )}
    </section>
  );
}

/** What the child is asked, in both languages, and what the question is about. */
export function QuestionCard({ form, change, errors, letters }: Props) {
  const { dict, locale } = useI18n();
  const e = dict.placementAdmin.editor;
  const id = useId();
  if (form.kind === "passage") return null;
  const prompt = form.kind === "reading_prompt";
  // The reading prompt's body is its words: its errors are "ar" and "en"
  const errorOf = (side: "ar" | "en") => (prompt ? errors[side] : errors[`prompt.${side}`]);
  const setPrompt = (side: "ar" | "en", value: string) =>
    change({ prompt: { ...form.prompt, [side]: value } });
  return (
    <section className={CARD}>
      <TextField
        id={id + "-ar"}
        label={prompt ? e.readingAr : e.promptAr}
        hint={prompt ? e.readingHint : undefined}
        error={errorOf("ar")}
        dir="rtl"
        lang="ar"
        value={form.prompt.ar}
        onChange={(event) => setPrompt("ar", event.target.value)}
      />
      <TextField
        id={id + "-en"}
        label={prompt ? e.readingEn : e.promptEn}
        error={errorOf("en")}
        dir="ltr"
        lang="en"
        value={form.prompt.en}
        onChange={(event) => setPrompt("en", event.target.value)}
      />
      {form.kind === "arabic_choice" && (
        <TextField
          id={id + "-text"}
          label={e.text}
          error={errors.text}
          dir="rtl"
          lang="ar"
          maxLength={60}
          value={form.text}
          onChange={(event) => change({ text: event.target.value })}
        />
      )}
      {form.kind === "arabic_read" && (
        <TextField
          id={id + "-expected"}
          label={e.expected}
          hint={e.expectedHint}
          error={errors.expected}
          dir="rtl"
          lang="ar"
          value={form.expected}
          onChange={(event) => change({ expected: event.target.value })}
        />
      )}
      {form.kind === "arabic_listen" && (
        <>
          {letters && !letters.recordings && (
            <AlertBanner tone="warning">{e.noRecordings}</AlertBanner>
          )}
          <div className="flex flex-col gap-2">
            <label htmlFor={id + "-letter"} className="leading-6 font-bold text-ink">
              {e.letter}
            </label>
            <select
              id={id + "-letter"}
              value={form.letter}
              aria-invalid={errors["letterAudio.code"] ? true : undefined}
              aria-describedby={noteOf(id + "-letter", errors["letterAudio.code"])}
              onChange={(event) => change({ letter: event.target.value })}
              className={`${SELECT} ${errors["letterAudio.code"] ? "border-danger" : "border-control"}`}
            >
              <option value="">{e.chooseLetter}</option>
              {(letters?.letters ?? []).map((letter) => (
                // A letter with no recording cannot be played
                <option key={letter.code} value={letter.code} disabled={!letter.hasAudio}>
                  {fill(locale, letter.hasAudio ? "{letter}" : e.noAudio, {
                    letter: `${letter.letter} · ${letter.name[locale]}`,
                  })}
                </option>
              ))}
            </select>
            <FieldNote
              id={id + "-letter"}
              error={errors["letterAudio.code"] ?? errors.letterAudio}
            />
          </div>
          <ChipChoice
            legend={e.letterKind}
            name={id + "-heard"}
            options={(["sound", "name"] as const).map((value) => ({
              value,
              label: e.letterKinds[value],
            }))}
            value={form.letterKind}
            onChange={(letterKind) => change({ letterKind })}
          />
        </>
      )}
    </section>
  );
}

/** The choices, each in both languages or one, and the one that is right. */
export function ChoicesCard({ form, change, errors, readOnly }: Props) {
  const { dict, locale } = useI18n();
  const e = dict.placementAdmin.editor;
  const id = useId();
  const setChoice = (index: number, side: "ar" | "en", value: string) =>
    change({
      choices: form.choices.map((choice, i) =>
        i === index ? { ...choice, [side]: value } : choice,
      ),
    });
  const listError = errors.answer ?? errors.choices;
  return (
    <fieldset className={CARD} aria-describedby={noteOf(id, listError)}>
      <legend className="sr-only">{e.choices}</legend>
      <h2 aria-hidden="true" className="text-xl font-bold text-ink">
        {e.choices}
      </h2>
      <Switch
        label={e.sameChoices}
        checked={form.sameChoices}
        onChange={(sameChoices) => change({ sameChoices })}
      />
      <ol className="flex flex-col gap-4">
        {form.choices.map((choice, i) => {
          const n = i + 1;
          const right = choice.id === form.answer;
          return (
            <li
              key={choice.id}
              className={`flex flex-col gap-3 rounded-control border-2 p-3 ${right ? "border-primary bg-secondary/40" : "border-line"}`}
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-ink">{fill(locale, e.choice, { n })}</span>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 font-medium text-ink">
                  <input
                    type="radio"
                    name={id + "-answer"}
                    checked={right}
                    onChange={() => change({ answer: choice.id })}
                    className="size-5 accent-primary"
                  />
                  {e.rightAnswer}
                </label>
                {!readOnly && form.choices.length > MIN_CHOICES && (
                  <button
                    type="button"
                    onClick={() => change(withoutChoice(form, i))}
                    className={`ms-auto min-h-11 rounded-control px-3 text-sm font-bold text-danger underline ${FOCUS_RING}`}
                  >
                    {fill(locale, e.removeChoice, { n })}
                  </button>
                )}
              </div>
              <div className={`grid gap-3 ${form.sameChoices ? "" : "md:grid-cols-2"}`}>
                <TextField
                  id={`${id}-${choice.id}-ar`}
                  label={
                    form.sameChoices
                      ? fill(locale, e.choice, { n })
                      : fill(locale, e.choiceAr, { n })
                  }
                  error={errors[`choices.${i}.ar`]}
                  dir="rtl"
                  lang="ar"
                  value={choice.ar}
                  onChange={(event) => setChoice(i, "ar", event.target.value)}
                />
                {!form.sameChoices && (
                  <TextField
                    id={`${id}-${choice.id}-en`}
                    label={fill(locale, e.choiceEn, { n })}
                    error={errors[`choices.${i}.en`]}
                    dir="auto"
                    value={choice.en}
                    onChange={(event) => setChoice(i, "en", event.target.value)}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {!readOnly && form.choices.length < MAX_CHOICES && (
        <button
          type="button"
          onClick={() => change({ choices: withChoice(form.choices) })}
          className={`min-h-11 self-start rounded-control border-2 border-control px-4 font-bold text-primary hover:border-control-hover ${FOCUS_RING}`}
        >
          {e.addChoice}
        </button>
      )}
      <FieldNote id={id} error={listError} />
    </fieldset>
  );
}
