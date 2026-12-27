import { AlertBanner, Button, SelectField, TextField } from "@tibyan/ui";
import { useId, useState } from "react";
import {
  type BuiltIn,
  type LetterContent,
  type LetterQuestionContent,
  type SentenceContent,
  type WordContent,
  createArabicItem,
  refusal,
  updateArabicItem,
} from "@/features/content/api/arabic-items-api";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import {
  ITEM_CARD,
  type Editing,
  type Loaded,
  lettersOf,
  newQuestion,
  tidy,
  tokenNow,
  TextPair,
  ChoicesEditor,
} from "./item-parts";

/** The fields of a letter. */
function LetterForm({
  value,
  onChange,
}: {
  value: LetterContent;
  onChange: (v: LetterContent) => void;
}) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const id = useId();
  return (
    <>
      <TextField
        id={id}
        label={a.letter}
        hint={a.letterHint}
        dir="rtl"
        lang="ar"
        maxLength={2}
        value={value.letter}
        onChange={(event) => onChange({ ...value, letter: event.target.value })}
      />
      <TextPair
        label={{ ar: a.letterNameAr, en: a.letterNameEn }}
        value={value.name}
        onChange={(name) => onChange({ ...value, name })}
      />
    </>
  );
}

/** The fields of a word. */
function WordForm({ value, onChange }: { value: WordContent; onChange: (v: WordContent) => void }) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const id = useId();
  return (
    <>
      <TextField
        id={id}
        label={a.word}
        hint={a.wordHint}
        dir="rtl"
        lang="ar"
        value={value.word}
        onChange={(event) => onChange({ ...value, word: event.target.value })}
      />
      <TextPair
        label={{ ar: a.meaningAr, en: a.meaningEn }}
        value={value.meaning}
        onChange={(meaning) => onChange({ ...value, meaning })}
      />
      <label className="flex items-center gap-2 leading-6 font-bold text-ink">
        <input
          type="checkbox"
          checked={Boolean(value.question)}
          onChange={(event) =>
            onChange({
              word: value.word,
              meaning: value.meaning,
              ...(event.target.checked ? { question: newQuestion() } : {}),
            })
          }
        />
        {a.meaningQuestion}
      </label>
      {value.question && (
        <ChoicesEditor
          value={value.question}
          onChange={(question) => onChange({ ...value, question })}
        />
      )}
    </>
  );
}

/** The fields of a sentence. */
function SentenceForm({
  value,
  onChange,
  words,
}: {
  value: SentenceContent;
  onChange: (v: SentenceContent) => void;
  words: { code: string; word: string }[];
}) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const id = useId();
  const parts = value.sentence.trim() === "" ? [] : value.sentence.trim().split(/\s+/);
  return (
    <>
      <TextField
        id={`${id}-sentence`}
        label={a.sentence}
        hint={a.sentenceHint}
        dir="rtl"
        lang="ar"
        value={value.sentence}
        onChange={(event) => onChange({ ...value, sentence: event.target.value })}
      />
      <SelectField
        id={`${id}-gap`}
        label={a.gap}
        value={String(value.gap)}
        onChange={(event) => onChange({ ...value, gap: Number(event.target.value) })}
        options={(parts.length > 0 ? parts : [""]).map((part, at) => ({
          value: String(at),
          label: `${at + 1}. ${part}`,
        }))}
      />
      <SelectField
        id={`${id}-word`}
        label={a.gapWord}
        hint={a.gapWordHint}
        value={value.wordCode}
        onChange={(event) => onChange({ ...value, wordCode: event.target.value })}
        options={[
          { value: "", label: a.chooseWord },
          ...words.map((word) => ({ value: word.code, label: word.word })),
        ]}
      />
      <TextField
        id={`${id}-en`}
        label={a.sentenceEn}
        dir="ltr"
        lang="en"
        value={value.en}
        onChange={(event) => onChange({ ...value, en: event.target.value })}
      />
    </>
  );
}

/** The fields of a letter's question. */
function LetterQuestionForm({
  value,
  onChange,
  letters,
}: {
  value: LetterQuestionContent;
  onChange: (v: LetterQuestionContent) => void;
  letters: BuiltIn["letters"];
}) {
  const { dict, locale } = useI18n();
  const a = dict.contentAdmin.add.arabicItems;
  const id = useId();
  return (
    <>
      <SelectField
        id={id}
        label={a.letter}
        value={value.letterCode}
        onChange={(event) => onChange({ ...value, letterCode: event.target.value })}
        options={[
          { value: "", label: a.chooseLetter },
          ...letters.map((letter) => ({
            value: letter.code,
            label: `${letter.letter} · ${letter.name[locale === "ar" ? "ar" : "en"]}`,
          })),
        ]}
      />
      <TextPair
        label={{ ar: a.promptAr, en: a.promptEn }}
        value={value.prompt}
        onChange={(prompt) => onChange({ ...value, prompt })}
      />
      <ChoicesEditor value={value} onChange={(question) => onChange({ ...value, ...question })} />
    </>
  );
}

/** The form of an item, by its kind. */
export function ItemEditor({
  editing,
  loaded,
  onCancel,
  onSaved,
}: {
  editing: Editing;
  loaded: Loaded;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const [content, setContent] = useState(editing.content);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const words = [
    ...loaded.builtIn.words,
    ...loaded.items
      .filter((item) => item.kind === "word")
      .map((item) => ({ code: item.code, word: (item.content as WordContent).word })),
  ];

  async function save() {
    const token = tokenNow();
    if (!token) return;
    setBusy(true);
    setProblem(null);
    const sent = tidy(editing.kind, content);
    const result: ApiResult<unknown> = editing.code
      ? await updateArabicItem(token, editing.code, sent)
      : await createArabicItem(token, editing.kind, sent);
    setBusy(false);
    if (result.ok) onSaved();
    else if (!result.ok && result.error.kind === "conflict") setProblem(a.inUse);
    else setProblem(refusal(result) ?? a.failed);
  }

  return (
    <div className={`${ITEM_CARD} border-primary`}>
      <h3 className="text-lg leading-7 font-bold text-ink">
        {editing.code ? a.editTitle : a.newTitle[editing.kind]}
      </h3>
      {editing.kind === "letter" && (
        <LetterForm value={content as LetterContent} onChange={setContent} />
      )}
      {editing.kind === "word" && <WordForm value={content as WordContent} onChange={setContent} />}
      {editing.kind === "sentence" && (
        <SentenceForm value={content as SentenceContent} onChange={setContent} words={words} />
      )}
      {editing.kind === "letterQuestion" && (
        <LetterQuestionForm
          value={content as LetterQuestionContent}
          onChange={setContent}
          letters={lettersOf(loaded)}
        />
      )}
      {problem && <AlertBanner tone="danger">{problem}</AlertBanner>}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => void save()} disabled={busy}>
          {a.save}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          {a.cancel}
        </Button>
      </div>
    </div>
  );
}
