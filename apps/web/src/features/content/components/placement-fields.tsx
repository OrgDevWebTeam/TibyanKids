import { AlertBanner, TextField } from "@tibyan/ui";
import { useId } from "react";
import {
  DIFFICULTIES,
  MAX_CHOICES,
  MIN_CHOICES,
  hasChoices,
  withChoice,
  withoutChoice,
  type PlacementForm,
} from "@/features/content/utils/placement-form";
import {
  PLACEMENT_AGE_BANDS,
  type LetterOption,
  type ReferenceAyah,
} from "@/features/content/api/placement-items-api";
import { ageLabel } from "@/features/content/utils/content-list";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import { ChipChoice, FieldNote, Switch, ToggleChips, noteOf } from "./form-parts";
import { CARD } from "./planet-form";
import { fill } from "./placement-parts";

// The fields of the placement item editor, for each kind of item (features/content/utils/placement-form.ts).
// Read-only, the same fields show a version that cannot change, and the reviewer's view of it.

/** The fields this editor shows an error on: any other error is listed over the form. */
export const shownField = (key: string) =>
  /^(code|ageBands|prompt\.(ar|en)|ar|en|step|difficulty|text|letterAudio(\.code)?|expected|ayah|choices(\.\d+\.(ar|en))?|answer|surah|ayat|qalqala|phase)$/.test(
    key,
  );

const SELECT = `min-h-14 w-full rounded-control border-2 bg-surface px-4 text-ink disabled:bg-surface-muted ${FOCUS_RING}`;

type Props = {
  form: PlacementForm;
  change: (patch: Partial<PlacementForm>) => void;
  /** What is wrong, by the body's path ("choices.1.ar"). */
  errors: Record<string, string>;
  readOnly: boolean;
  /** A new item: its code can be written. */
  isNew: boolean;
  letters: { recordings: boolean; letters: LetterOption[] } | null;
  ayat: ReferenceAyah[] | null;
};

export function PlacementFields(props: Props) {
  const { form, readOnly } = props;
  return (
    // A disabled fieldset disables every field inside it
    <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-6">
      <ItemCard {...props} />
      <QuestionCard {...props} />
      {form.kind === "quran_circle" && <AyahCard {...props} />}
      {hasChoices(form.kind) && <ChoicesCard {...props} />}
      {form.kind === "passage" && <PassageCard {...props} />}
    </fieldset>
  );
}

/** The code, the ages, the step and how hard it is. */
function ItemCard({ form, change, errors, isNew }: Props) {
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
function QuestionCard({ form, change, errors, letters }: Props) {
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

const ayahKey = (ayah: Pick<ReferenceAyah, "surah" | "ayah">) => `${ayah.surah}:${ayah.ayah}`;

/** A circle question's ayah, chosen from the reference ayat, and its words to take an answer from. */
function AyahCard({ form, change, errors, ayat }: Props) {
  const { dict, locale } = useI18n();
  const e = dict.placementAdmin.editor;
  const id = useId();
  const chosen = ayat?.find((ayah) => ayahKey(ayah) === form.ayah);
  const others = chosen?.usedBy.filter((use) => use.code !== form.code) ?? [];
  const surahs = [...new Set((ayat ?? []).map(({ surah }) => surah))];

  /** The word becomes the right choice: the one marked right, else the first empty one. */
  function takeWord(word: string) {
    let at = form.choices.findIndex(({ id: choice }) => choice === form.answer);
    if (at < 0)
      at = Math.max(
        0,
        form.choices.findIndex(({ ar }) => !ar.trim()),
      );
    const choices = form.choices.map((choice, i) =>
      i === at ? { ...choice, ar: word, en: form.sameChoices ? word : choice.en || word } : choice,
    );
    change({ choices, answer: choices[at]?.id ?? "" });
  }

  return (
    <section className={CARD}>
      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="leading-6 font-bold text-ink">
          {e.ayah}
        </label>
        <select
          id={id}
          value={form.ayah}
          aria-invalid={errors.ayah ? true : undefined}
          aria-describedby={noteOf(id, errors.ayah)}
          onChange={(event) => change({ ayah: event.target.value })}
          className={`${SELECT} ${errors.ayah ? "border-danger" : "border-control"}`}
        >
          <option value="">{e.chooseAyah}</option>
          {surahs.map((surah) => {
            const inSurah = (ayat ?? []).filter((ayah) => ayah.surah === surah);
            return (
              <optgroup key={surah} label={inSurah[0]?.surahName[locale]}>
                {inSurah.map((ayah) => (
                  <option key={ayahKey(ayah)} value={ayahKey(ayah)}>
                    {[ayah.surahName[locale], ayahKey(ayah)].join(" ")}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
        <FieldNote id={id} error={errors.ayah} />
      </div>
      {chosen && (
        <>
          {!!others.length && (
            <AlertBanner tone="warning">
              {fill(locale, e.usedBy, { codes: others.map(({ code }) => code).join(", ") })}
            </AlertBanner>
          )}
          <p className="text-sm font-medium text-ink-muted">{e.ayahWords}</p>
          <div
            dir="rtl"
            lang="ar"
            className="flex flex-wrap gap-2 rounded-control bg-background p-3"
          >
            {chosen.words.map((word) => (
              <button
                key={word.position}
                type="button"
                aria-label={fill(locale, e.useWord, { word: word.text })}
                onClick={() => takeWord(word.text)}
                className={`min-h-11 rounded-control border-2 border-control bg-surface px-3 font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif] text-xl text-ink hover:border-control-hover ${FOCUS_RING}`}
              >
                {word.text}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** The choices, each in both languages or one, and the one that is right. */
function ChoicesCard({ form, change, errors, readOnly }: Props) {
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

/** A passage: a surah, its ayat that follow each other, the words with a qalqala, and the phase. */
function PassageCard({ form, change, errors, ayat }: Props) {
  const { dict, locale } = useI18n();
  const e = dict.placementAdmin.editor;
  const id = useId();
  const surahs = [...new Map((ayat ?? []).map((ayah) => [ayah.surah, ayah.surahName])).entries()];
  const inSurah = (ayat ?? []).filter((ayah) => ayah.surah === form.surah);
  // The words of the ayat read, and those already chosen, as they were written
  const words = [
    ...new Set([
      ...inSurah
        .filter((ayah) => form.ayat.includes(ayah.ayah))
        .flatMap((ayah) => ayah.words.map(({ text }) => text)),
      ...form.qalqala,
    ]),
  ];
  const others = inSurah
    .filter((ayah) => form.ayat.includes(ayah.ayah))
    .flatMap((ayah) => ayah.usedBy.filter((use) => use.code !== form.code).map(({ code }) => code));
  const toggle = <T,>(list: readonly T[], value: T) =>
    list.includes(value) ? list.filter((one) => one !== value) : [...list, value];

  return (
    <section className={CARD}>
      <div className="flex flex-col gap-2">
        <label htmlFor={id + "-surah"} className="leading-6 font-bold text-ink">
          {e.surah}
        </label>
        <select
          id={id + "-surah"}
          value={form.surah ?? ""}
          aria-invalid={errors.surah ? true : undefined}
          aria-describedby={noteOf(id + "-surah", errors.surah)}
          // Another surah: its ayat and words are chosen again
          onChange={(event) =>
            change({ surah: Number(event.target.value) || null, ayat: [], qalqala: [] })
          }
          className={`${SELECT} ${errors.surah ? "border-danger" : "border-control"}`}
        >
          <option value="">{e.chooseSurah}</option>
          {surahs.map(([surah, name]) => (
            <option key={surah} value={surah}>
              {[name[locale], surah].join(" · ")}
            </option>
          ))}
        </select>
        <FieldNote id={id + "-surah"} error={errors.surah} />
      </div>

      {form.surah && (
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={noteOf(id + "-ayat", errors.ayat, e.ayatHint)}
        >
          <legend className="mb-2 leading-6 font-bold text-ink">{e.ayat}</legend>
          {inSurah.map((ayah) => (
            <label
              key={ayah.ayah}
              className="flex cursor-pointer items-start gap-3 rounded-control p-2 hover:bg-surface-muted"
            >
              <input
                type="checkbox"
                checked={form.ayat.includes(ayah.ayah)}
                onChange={() =>
                  change({ ayat: toggle(form.ayat, ayah.ayah).sort((a, b) => a - b) })
                }
                className="mt-1.5 size-5 shrink-0 accent-primary"
              />
              <span className="font-bold text-ink">{ayah.ayah}</span>
              <span
                dir="rtl"
                lang="ar"
                className="font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif] text-lg text-ink"
              >
                {ayah.text}
              </span>
            </label>
          ))}
          <FieldNote id={id + "-ayat"} hint={e.ayatHint} error={errors.ayat} />
          {!!others.length && (
            <AlertBanner tone="warning">
              {fill(locale, e.usedBy, { codes: [...new Set(others)].join(", ") })}
            </AlertBanner>
          )}
        </fieldset>
      )}

      {!!words.length && (
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={noteOf(id + "-qalqala", errors.qalqala, e.qalqalaHint)}
        >
          <legend className="mb-2 leading-6 font-bold text-ink">{e.qalqala}</legend>
          <div dir="rtl" lang="ar" className="flex flex-wrap gap-2">
            {words.map((word) => {
              const on = form.qalqala.includes(word);
              return (
                <button
                  key={word}
                  type="button"
                  aria-pressed={on}
                  onClick={() => change({ qalqala: toggle(form.qalqala, word) })}
                  className={`min-h-11 rounded-full border-2 px-4 font-[Amiri_Quran,Amiri,'Noto_Naskh_Arabic',serif] text-lg ${FOCUS_RING} ${
                    on
                      ? "border-primary bg-secondary text-on-secondary"
                      : "border-control bg-surface text-ink"
                  }`}
                >
                  {word}
                </button>
              );
            })}
          </div>
          <FieldNote id={id + "-qalqala"} hint={e.qalqalaHint} error={errors.qalqala} />
        </fieldset>
      )}

      <TextField
        id={id + "-phase"}
        label={e.phase}
        error={errors.phase}
        type="number"
        min={1}
        dir="ltr"
        value={String(form.phase)}
        onChange={(event) => change({ phase: Number(event.target.value) })}
        className="max-w-32"
      />
    </section>
  );
}
