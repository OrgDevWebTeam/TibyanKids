import { Button, TextField } from "@tibyan/ui";
import { type ReactNode, useState } from "react";
import {
  CHOICES,
  FAITH_SOURCES,
  LEVELS,
  MANNERS_PLACES,
  MOST_QUESTIONS,
  type Planet,
  type PlanetForm,
  type PlanetMissing,
  type Question,
  type Words,
  newQuestion,
} from "@/features/content-admin/add-planet";
import { AGE_BANDS } from "@/features/content-admin/add-content";
import { ageLabel } from "@/features/content-admin/content-list";
import {
  BookOpenIcon,
  CloseIcon,
  PlusIcon,
  TargetIcon,
  TrashIcon,
  UsersIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { formatNumber, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import {
  ChipChoice,
  ChoiceCard,
  FieldNote,
  FormSelect,
  LanguageFrame,
  sidesFor,
} from "./form-parts";

// The Faith and Manners form of Add content (tibyan v2, "content admin" · Planet content): the
// details, the Faith or the Manners card and the challenges. The video card is apart
// (video-card.tsx), and the page puts it between the card and the challenges, as in the design.

export const CARD = "flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6";
export const SUBTITLE = "text-[13px] leading-5 font-medium text-ink-muted";

/** A card's title and its line under it; `small` for a panel inside a card. */
export function CardHeading({
  id,
  title,
  sub,
  small = false,
}: {
  id: string;
  title: string;
  sub?: string;
  small?: boolean;
}) {
  const Heading = small ? "h3" : "h2";
  return (
    <div className="flex flex-col gap-1">
      <Heading
        id={id}
        className={small ? "leading-6 font-bold text-ink" : "text-xl leading-7 font-bold text-ink"}
      >
        {title}
      </Heading>
      {sub && <p className={SUBTITLE}>{sub}</p>}
    </div>
  );
}

type Props = {
  planet: Planet;
  form: PlanetForm;
  set: (patch: Partial<PlanetForm>) => void;
  shown: readonly string[];
};

/** Both languages of one or more fields, English on the left (sidesFor). */
function BothLanguages({ children }: { children: (lang: "en" | "ar") => ReactNode }) {
  const { dict, locale } = useI18n();
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {sidesFor(locale).map((lang) => (
        <LanguageFrame key={lang} lang={lang} labels={dict.contentAdmin.add.panels[lang]}>
          {children(lang)}
        </LanguageFrame>
      ))}
    </div>
  );
}

const missingKey = (key: "learns" | "situation" | "goodManner", lang: "en" | "ar") =>
  (lang === "en" ? key : `${key}Ar`) as PlanetMissing;

/** New and Edit planet content choose Faith or Manners in the details card. */
export type CategoryChoice = {
  value: Planet | null;
  onChange: (planet: Planet) => void;
  /** A saved lesson keeps its planet. */
  locked?: boolean;
};

/** The details card: the title in both languages, the category when asked, age band and level. */
export function PlanetDetails({
  form,
  set,
  shown,
  category,
}: Omit<Props, "planet"> & { category?: CategoryChoice }) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  return (
    <section className={CARD} aria-labelledby="planet-details">
      <CardHeading
        id="planet-details"
        title={t.planetLesson.details}
        sub={t.planetLesson.detailsSub}
      />
      <BothLanguages>
        {(lang) => (
          <TextField
            id={`planet-title-${lang}`}
            label={t.panels[lang].title}
            // New and Edit planet content give an example, as in the design
            placeholder={category ? t.panels[lang].planetTitleHint : undefined}
            value={lang === "en" ? form.title : form.arabicTitle}
            dir={lang === "ar" ? "rtl" : "ltr"}
            maxLength={200}
            onChange={(event) =>
              set(
                lang === "en" ? { title: event.target.value } : { arabicTitle: event.target.value },
              )
            }
            error={
              shown.includes(lang === "en" ? "title" : "arabicTitle")
                ? t.panels[lang].titleError
                : undefined
            }
            className="min-h-16!"
          />
        )}
      </BothLanguages>
      {category && <Category {...category} error={shown.includes("category")} />}
      <div className="grid gap-4 md:grid-cols-2">
        <FormSelect
          label={t.age}
          value={form.age}
          options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
          onChange={(age) => set({ age })}
        />
        <FormSelect
          label={t.planetLesson.level}
          value={form.level}
          options={LEVELS.map((value, index) => ({
            value,
            label: t.planetLesson.levelOption.replace("{n}", String(index + 1)),
          }))}
          onChange={(level) => set({ level })}
        />
      </div>
    </section>
  );
}

/** Ola's Category: Faith or Manners, as two radio cards. */
function Category({ value, onChange, locked = false, error }: CategoryChoice & { error: boolean }) {
  const { dict } = useI18n();
  const p = dict.contentAdmin.add.planetLesson;
  return (
    <fieldset
      className="flex flex-col gap-2"
      aria-describedby={error ? "planet-category-error" : undefined}
    >
      <legend className="mb-2 leading-6 font-bold text-ink">{p.category.label}</legend>
      <div className="grid gap-4 md:grid-cols-2">
        <ChoiceCard
          name="planet-category"
          checked={value === "faith"}
          onChange={() => onChange("faith")}
          icon={<BookOpenIcon className="size-5" />}
          title={p.faith.title}
          hint={p.category.faithHint}
          disabled={locked}
        />
        <ChoiceCard
          name="planet-category"
          checked={value === "character"}
          onChange={() => onChange("character")}
          icon={<UsersIcon className="size-5" />}
          title={p.manners.title}
          hint={p.category.mannersHint}
          disabled={locked}
        />
      </div>
      {error && <FieldNote id="planet-category" error={p.category.error} />}
    </fieldset>
  );
}

/** The Faith card (source, reference, what the child learns) or the Manners card. */
export function PlanetCard({ planet, form, set, shown }: Props) {
  const { dict } = useI18n();
  const t = dict.contentAdmin.add;
  const words = (key: "learns" | "situation" | "goodManner", lang: "en" | "ar") => (
    <TextField
      id={`planet-${key}-${lang}`}
      label={t.panels[lang][key]}
      value={form[key][lang]}
      dir={lang === "ar" ? "rtl" : "ltr"}
      maxLength={500}
      onChange={(event) => set({ [key]: { ...form[key], [lang]: event.target.value } })}
      error={shown.includes(missingKey(key, lang)) ? t.panels[lang][`${key}Error`] : undefined}
      className="min-h-16!"
    />
  );

  if (planet === "faith") {
    const f = t.planetLesson.faith;
    return (
      <section className={CARD} aria-labelledby="planet-faith">
        <CardHeading id="planet-faith" title={f.title} sub={f.sub} />
        <div className="grid gap-4 md:grid-cols-2">
          <FormSelect
            label={f.source}
            placeholder={f.sourcePlaceholder}
            value={form.source}
            options={FAITH_SOURCES.map((value) => ({ value, label: f.sources[value] }))}
            onChange={(source) => set({ source })}
            error={shown.includes("source") ? f.sourceError : undefined}
          />
          <TextField
            id="planet-reference"
            label={f.reference}
            value={form.reference}
            maxLength={200}
            onChange={(event) => set({ reference: event.target.value })}
            error={shown.includes("reference") ? f.referenceError : undefined}
            className="min-h-16!"
          />
        </div>
        <BothLanguages>{(lang) => words("learns", lang)}</BothLanguages>
      </section>
    );
  }

  const m = t.planetLesson.manners;
  return (
    <section className={CARD} aria-labelledby="planet-manners">
      <CardHeading id="planet-manners" title={m.title} sub={m.sub} />
      <ChipChoice
        legend={m.place}
        name="manners-place"
        value={form.place}
        options={MANNERS_PLACES.map((value) => ({ value, label: m.places[value] }))}
        onChange={(place) => set({ place })}
        error={shown.includes("place") ? m.placeError : undefined}
      />
      <BothLanguages>
        {(lang) => (
          <>
            {words("situation", lang)}
            {words("goodManner", lang)}
          </>
        )}
      </BothLanguages>
    </section>
  );
}

/** Challenges · optional: keep them or leave them out, and the questions, one open at a time. */
export function Challenges({ form, set, shown }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const c = t.planetLesson.challenges;
  const [open, setOpen] = useState<number | null>(form.questions.at(-1)?.key ?? null);
  const count = form.questions.length;

  const change = (key: number, next: Question) =>
    set({ questions: form.questions.map((question) => (question.key === key ? next : question)) });
  function add() {
    const key = Math.max(0, ...form.questions.map((question) => question.key)) + 1;
    set({ questions: [...form.questions, newQuestion(key)] });
    setOpen(key);
  }
  function remove(key: number) {
    set({ questions: form.questions.filter((question) => question.key !== key) });
    setOpen(null);
  }

  return (
    <section className={CARD} aria-labelledby="planet-challenges">
      <CardHeading id="planet-challenges" title={c.title} sub={c.sub} />
      <div
        role="radiogroup"
        aria-labelledby="planet-challenges"
        className="grid gap-4 md:grid-cols-2"
      >
        <ChoiceCard
          name="challenges"
          checked={form.keepChallenges}
          onChange={() =>
            set({
              keepChallenges: true,
              questions: count > 0 ? form.questions : [newQuestion(1)],
            })
          }
          icon={<TargetIcon className="size-5" />}
          title={c.keep}
          hint={c.keepHint}
        />
        <ChoiceCard
          name="challenges"
          checked={!form.keepChallenges}
          onChange={() => set({ keepChallenges: false })}
          icon={<CloseIcon className="size-5" />}
          title={c.leave}
          hint={c.leaveHint}
        />
      </div>

      {form.keepChallenges && (
        <>
          {form.questions.map((question, index) =>
            question.key === open ? (
              <QuestionEditor
                key={question.key}
                number={index + 1}
                question={question}
                onChange={(next) => change(question.key, next)}
                onRemove={() => remove(question.key)}
              />
            ) : (
              <div
                key={question.key}
                className="flex min-h-18 items-center gap-3 rounded-card border border-line p-3.5"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary leading-6 font-bold text-on-secondary">
                  {formatNumber(locale, index + 1)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <bdi className="truncate leading-6 font-bold text-ink">
                    {question.prompt.en.trim() ||
                      question.prompt.ar.trim() ||
                      c.question.replace("{n}", formatNumber(locale, index + 1))}
                  </bdi>
                  <span className={SUBTITLE}>{c.choicesCount}</span>
                </span>
                <button
                  type="button"
                  aria-label={c.editLabel.replace("{n}", formatNumber(locale, index + 1))}
                  onClick={() => setOpen(question.key)}
                  className={`min-h-11 rounded-sm px-2 font-bold text-primary underline underline-offset-4 ${FOCUS_RING}`}
                >
                  {c.edit}
                </button>
              </div>
            ),
          )}
          {shown.includes("questions") && (
            <FieldNote id="planet-questions" error={t.panels[locale].questionError} />
          )}
          <Button
            variant="secondary"
            disabled={count >= MOST_QUESTIONS}
            onClick={add}
            className="w-full gap-2"
          >
            <PlusIcon className="size-5 shrink-0" />
            {c.add}
          </Button>
          <p className={SUBTITLE}>{plural(locale, count, c.added)}</p>
        </>
      )}
    </section>
  );
}

/** One open question: the prompt and three choices in each language, and the correct one. */
function QuestionEditor({
  number,
  question,
  onChange,
  onRemove,
}: {
  number: number;
  question: Question;
  onChange: (next: Question) => void;
  onRemove: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const c = t.planetLesson.challenges;
  const shownNumber = formatNumber(locale, number);
  const setWords = (words: Words, lang: "en" | "ar", value: string) => ({
    ...words,
    [lang]: value,
  });

  return (
    <div className="flex flex-col gap-4 rounded-card bg-secondary/40 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <p className="leading-6 font-bold text-ink">{c.question.replace("{n}", shownNumber)}</p>
        <button
          type="button"
          aria-label={c.remove.replace("{n}", shownNumber)}
          onClick={onRemove}
          className={`grid size-11 place-items-center rounded-full text-primary hover:bg-secondary ${FOCUS_RING}`}
        >
          <TrashIcon className="size-5" />
        </button>
      </div>
      <BothLanguages>
        {(lang) => {
          const p = t.panels[lang];
          const dir = lang === "ar" ? "rtl" : "ltr";
          return (
            <>
              <TextField
                id={`question-${question.key}-${lang}`}
                label={p.question}
                value={question.prompt[lang]}
                dir={dir}
                maxLength={500}
                onChange={(event) =>
                  onChange({
                    ...question,
                    prompt: setWords(question.prompt, lang, event.target.value),
                  })
                }
                className="min-h-16!"
              />
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-3 leading-6 font-bold text-ink">{p.choices}</legend>
                {Array.from({ length: CHOICES }, (_, place) => {
                  const letter = p.letters[place] ?? "";
                  const correct = question.answer === place;
                  const choice = question.choices[place] ?? { en: "", ar: "" };
                  return (
                    <div
                      key={place}
                      className={`flex min-h-18 items-center gap-3 rounded-card border-2 p-3 ${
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
                          value={choice[lang]}
                          maxLength={500}
                          aria-label={p.choiceLabel.replace("{letter}", letter)}
                          placeholder={p.choiceLabel.replace("{letter}", letter)}
                          onChange={(event) =>
                            onChange({
                              ...question,
                              choices: question.choices.map((other, at) =>
                                at === place ? setWords(other, lang, event.target.value) : other,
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
                        name={`answer-${question.key}-${lang}`}
                        checked={correct}
                        aria-label={`${p.correct}: ${letter}`}
                        onChange={() => onChange({ ...question, answer: place })}
                        className="size-6 shrink-0 accent-primary"
                      />
                    </div>
                  );
                })}
              </fieldset>
            </>
          );
        }}
      </BothLanguages>
    </div>
  );
}
