import { Button, TextField } from "@tibyan/ui";
import { useId } from "react";
import {
  type ArabicItem,
  type ArabicItemKind,
  type BuiltIn,
  type ItemContent,
  type LetterContent,
  type Question,
  type SentenceContent,
  type Text,
  renumbered,
} from "@/features/content/api/arabic-items-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

// The content admin's own Arabic items (no design from Ola yet): letters, words with their meaning
// question, sentences with their gap, and questions after a letter (docs/contracts/arabic-items.md). The app's own items are listed to read. A letter needs
// its name and its sound, uploaded here. A word or a sentence needs the pet's voice: the AI makes takes, marks those it hears the text in, and the content
// admin approves one (docs/contracts/arabic-voice.md). Then children get it, after
// the others of its level; Planets Content changes the order.

export const CARD = "flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6";
export const SUBTITLE = "text-[13px] leading-5 font-medium text-ink-muted";
export const ITEM_CARD = "flex flex-col gap-3 rounded-card border border-line p-3 md:p-4";
export const KINDS: ArabicItemKind[] = ["letter", "word", "sentence", "letterQuestion"];

const MAX_CHOICES = 6;

const MIN_CHOICES = 2;

export type Editing = { code: string | null; kind: ArabicItemKind; content: ItemContent };
export type Loaded = { builtIn: BuiltIn; items: ArabicItem[] };

/** The app's letters, then the admin's. */
export const lettersOf = ({ builtIn, items }: Loaded): BuiltIn["letters"] => [
  ...builtIn.letters,
  ...items
    .filter((item) => item.kind === "letter")
    .map(({ code, content }) => ({ code, ...(content as LetterContent) })),
];

/** A question with two empty choices, the first one the answer. */
export const newQuestion = (): Question => ({
  choices: renumbered([
    { ar: "", en: "" },
    { ar: "", en: "" },
  ]),
  answer: "a",
});

/** The content as the API takes it: a sentence's words one space apart. */
export function tidy(kind: ArabicItemKind, content: ItemContent): ItemContent {
  if (kind !== "sentence") return content;
  const sentence = content as SentenceContent;
  return { ...sentence, sentence: sentence.sentence.trim().split(/\s+/).join(" ") };
}

/** A word and what it means, on one line. */
export const withMeaning = (word: string, meaning: string) => `${word} · ${meaning}`;

/** The signed-in token, or null. */
export function tokenNow(): string | null {
  const session = getSession();
  return session.status === "signed-in" ? session.token : null;
}

/** Two text fields: Arabic and English. */
export function TextPair({
  label,
  value,
  onChange,
}: {
  label: { ar: string; en: string };
  value: Text;
  onChange: (value: Text) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <TextField
        id={`${id}-ar`}
        label={label.ar}
        dir="rtl"
        lang="ar"
        value={value.ar}
        onChange={(event) => onChange({ ...value, ar: event.target.value })}
      />
      <TextField
        id={`${id}-en`}
        label={label.en}
        dir="ltr"
        lang="en"
        value={value.en}
        onChange={(event) => onChange({ ...value, en: event.target.value })}
      />
    </div>
  );
}

/** A question's choices: each in Arabic and English, one of them the answer. */
// The choices' ids (a, b, c…) as an Arabic page shows them
const ARABIC_IDS = ["أ", "ب", "ج", "د", "هـ", "و"];

/** A choice's id as the page shows it: a, b, c… or أ، ب، ج… */
const shownId = (id: string, locale: string) =>
  locale === "ar" ? (ARABIC_IDS[id.charCodeAt(0) - 97] ?? id) : id;

export function ChoicesEditor({
  value,
  onChange,
}: {
  value: Question;
  onChange: (value: Question) => void;
}) {
  const { dict, locale } = useI18n();
  const a = dict.contentAdmin.add.arabicItems;
  const name = useId();
  const setChoices = (choices: Text[], answer = value.answer) => {
    const numbered = renumbered(choices);
    onChange({
      choices: numbered,
      answer: numbered.some((choice) => choice.id === answer) ? answer : "a",
    });
  };
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="leading-6 font-bold text-ink">{a.choices}</legend>
      {value.choices.map((choice, index) => (
        <div key={choice.id} className="flex flex-col gap-2 rounded-card bg-surface-muted p-3">
          <TextPair
            label={{
              ar: a.choiceAr.replace("{letter}", shownId(choice.id, locale)),
              en: a.choiceEn.replace("{letter}", shownId(choice.id, locale)),
            }}
            value={choice}
            onChange={(next) =>
              setChoices(value.choices.map((one, at) => (at === index ? next : one)))
            }
          />
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-ink">
              <input
                type="radio"
                name={name}
                checked={value.answer === choice.id}
                onChange={() => onChange({ ...value, answer: choice.id })}
              />
              {a.isAnswer}
            </label>
            {value.choices.length > MIN_CHOICES && (
              <Button
                variant="secondary"
                onClick={() =>
                  setChoices(
                    value.choices.filter((_, at) => at !== index),
                    value.answer === choice.id ? "a" : value.answer,
                  )
                }
              >
                {a.removeChoice}
              </Button>
            )}
          </div>
        </div>
      ))}
      {value.choices.length < MAX_CHOICES && (
        <div>
          <Button
            variant="secondary"
            onClick={() => setChoices([...value.choices, { ar: "", en: "" }])}
          >
            {a.addChoice}
          </Button>
        </div>
      )}
    </fieldset>
  );
}
