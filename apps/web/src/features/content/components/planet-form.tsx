import { Button, TextField } from "@tibyan/ui";
import {
  FAITH_SOURCES,
  FEWEST_CHOICES,
  LEVELS,
  MANNERS_PLACES,
  MOST_CHOICES,
  MOST_QUESTIONS,
  type Planet,
  type PlanetForm,
  type PlanetMissing,
  type Question,
  type Words,
  inOrder,
  newQuestion,
  videoLength,
  withoutChoice,
} from "@/features/content/utils/add-planet";
import { AGE_BANDS } from "@/features/content/utils/add-content";
import { ageLabel } from "@/features/content/utils/content-list";
import {
  BookOpenIcon,
  ClockIcon,
  CloseIcon,
  PlusIcon,
  TargetIcon,
  TrashIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { ChipChoice, ChoiceCard, FieldNote, FormSelect, Sides } from "./form-parts";

// The Faith and Manners form of Add content (tibyan v2, "content admin" · Planet content): the
// details, the Faith or the Manners card and the challenges. The video card is apart
// (video-card.tsx); lesson-parts.tsx puts it between the card and the challenges, as in the design.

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
      <Sides>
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
      </Sides>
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
          options={LEVELS.map((value) => ({
            value,
            label: dict.contentAdmin.content.levels[value],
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
        <Sides>{(lang) => words("learns", lang)}</Sides>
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
      <Sides>
        {(lang) => (
          <>
            {words("situation", lang)}
            {words("goodManner", lang)}
          </>
        )}
      </Sides>
    </section>
  );
}

/** Challenges · optional: keep them or leave them out, and the questions, one open at a time. */
export function Challenges({
  form,
  set,
  shown,
  open,
  onOpen: setOpen,
  moment,
}: Omit<Props, "planet"> & {
  /** The open question's key. */
  open: number | null;
  onOpen: (key: number | null) => void;
  moment: Moment;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const c = t.planetLesson.challenges;
  const count = form.questions.length;

  const change = (key: number, next: Question) =>
    set({
      questions: inOrder(
        form.questions.map((question) => (question.key === key ? next : question)),
      ),
    });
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
                moment={moment}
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
                  <span className={SUBTITLE}>
                    {[
                      moment &&
                        (question.at === null
                          ? c.afterVideo
                          : c.stopsAt.replace("{time}", clock(question.at))),
                      plural(locale, question.choices.length, c.choicesCount),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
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

/** The second the author's player is at (null before it plays) and the video's length; null with no video. */
type Moment = { now: number | null; length: number | null } | null;

/** "0:42", left to right in Arabic too, as the player shows it. */
export const clock = (seconds: number) => `\u2066${videoLength(Math.floor(seconds)) ?? ""}\u2069`;

const LINK = `inline-flex min-h-11 items-center rounded-sm font-bold text-link underline decoration-2 underline-offset-[3px] ${FOCUS_RING}`;

/** One open question: the prompt and two to four choices in each language, and the correct one. */
function QuestionEditor({
  number,
  question,
  onChange,
  onRemove,
  moment,
}: {
  number: number;
  question: Question;
  onChange: (next: Question) => void;
  onRemove: () => void;
  moment: Moment;
}) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  const c = t.planetLesson.challenges;
  const count = question.choices.length;
  const shownNumber = formatNumber(locale, number);
  const setWords = (words: Words, lang: "en" | "ar", value: string) => ({
    ...words,
    [lang]: value,
  });

  return (
    <div
      id={`question-card-${question.key}`}
      className="flex scroll-mt-28 flex-col gap-4 rounded-card bg-secondary/40 p-3.5"
    >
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
      {moment && <WhenAsked question={question} onChange={onChange} moment={moment} />}
      <Sides>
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
                {question.choices.map((choice, place) => {
                  const letter = p.letters[place] ?? formatNumber(lang, place + 1);
                  const correct = question.answer === place;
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
                      {count > FEWEST_CHOICES && (
                        <button
                          type="button"
                          aria-label={p.removeChoice.replace("{letter}", letter)}
                          onClick={() => onChange(withoutChoice(question, place))}
                          className={`-me-1 grid size-10 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-secondary hover:text-primary ${FOCUS_RING}`}
                        >
                          <CloseIcon className="size-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
                <p className="flex flex-wrap items-center gap-x-3">
                  {count < MOST_CHOICES && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...question,
                          choices: [...question.choices, { en: "", ar: "" }],
                        })
                      }
                      className={LINK}
                    >
                      {p.addAnyChoice}
                    </button>
                  )}
                  <span className={SUBTITLE}>{p.fewChoices}</span>
                </p>
              </fieldset>
            </>
          );
        }}
      </Sides>
    </div>
  );
}

/** When the question is asked: at a moment of the video, or after it. */
function WhenAsked({
  question,
  onChange,
  moment,
}: {
  question: Question;
  onChange: (next: Question) => void;
  moment: NonNullable<Moment>;
}) {
  const { dict } = useI18n();
  const c = dict.contentAdmin.add.planetLesson.challenges;
  const { at } = question;
  const { now, length } = moment;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-[13px] leading-5 font-bold text-ink">
          <ClockIcon className="size-4 text-primary" />
          {at === null ? c.afterVideo : c.stopsAt.replace("{time}", clock(at))}
        </span>
        {now !== null && (at === null || clock(now) !== clock(at)) && (
          <button
            type="button"
            onClick={() => onChange({ ...question, at: Math.round(now * 10) / 10 })}
            className={LINK}
          >
            {c.moveTo.replace("{time}", clock(now))}
          </button>
        )}
        {at !== null && (
          <button
            type="button"
            onClick={() => onChange({ ...question, at: null })}
            className={LINK}
          >
            {c.moveAfter}
          </button>
        )}
      </div>
      {at !== null && length !== null && at > length && (
        <p className="text-[13px] leading-5 font-medium text-danger">{c.tooLate}</p>
      )}
    </div>
  );
}
