import { AlertBanner, Button, SelectField, Skeleton, StatusBadge, TextField } from "@tibyan/ui";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  type ArabicItem,
  type ArabicItemKind,
  type BuiltIn,
  type ItemContent,
  type LetterContent,
  type LetterQuestionContent,
  type LetterRecording,
  type Question,
  type SentenceContent,
  type Text,
  type VoiceTake,
  type WordContent,
  approveVoice,
  createArabicItem,
  deleteArabicItem,
  emptyContent,
  letterRecording,
  listArabicItems,
  listVoiceTakes,
  makeVoiceTakes,
  needOf,
  refusal,
  renumbered,
  spokenText,
  takeAudio,
  updateArabicItem,
  uploadLetterRecording,
} from "@/features/content/api/arabic-items-api";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";

// The content admin's own Arabic items (no design from Ola yet): letters, words with their meaning
// question, sentences with their gap, and questions after a letter (docs/contracts/arabic-items.md). The app's own items are listed to read. A letter needs
// its name and its sound, uploaded here. A word or a sentence needs the pet's voice: the AI makes takes, marks those it hears the text in, and the content
// admin approves one (docs/contracts/arabic-voice.md). Then children get it, after
// the others of its level; Planets Content changes the order.

const CARD = "flex flex-col gap-4 rounded-card bg-surface p-4 md:p-6";
const SUBTITLE = "text-[13px] leading-5 font-medium text-ink-muted";
const ITEM_CARD = "flex flex-col gap-3 rounded-card border border-line p-3 md:p-4";
const KINDS: ArabicItemKind[] = ["letter", "word", "sentence", "letterQuestion"];
const MAX_CHOICES = 6;
const MIN_CHOICES = 2;

type Editing = { code: string | null; kind: ArabicItemKind; content: ItemContent };
type Loaded = { builtIn: BuiltIn; items: ArabicItem[] };

/** The app's letters, then the admin's. */
const lettersOf = ({ builtIn, items }: Loaded): BuiltIn["letters"] => [
  ...builtIn.letters,
  ...items
    .filter((item) => item.kind === "letter")
    .map(({ code, content }) => ({ code, ...(content as LetterContent) })),
];

/** A question with two empty choices, the first one the answer. */
const newQuestion = (): Question => ({
  choices: renumbered([
    { ar: "", en: "" },
    { ar: "", en: "" },
  ]),
  answer: "a",
});

/** The content as the API takes it: a sentence's words one space apart. */
function tidy(kind: ArabicItemKind, content: ItemContent): ItemContent {
  if (kind !== "sentence") return content;
  const sentence = content as SentenceContent;
  return { ...sentence, sentence: sentence.sentence.trim().split(/\s+/).join(" ") };
}

/** A word and what it means, on one line. */
const withMeaning = (word: string, meaning: string) => `${word} · ${meaning}`;

/** The signed-in token, or null. */
function tokenNow(): string | null {
  const session = getSession();
  return session.status === "signed-in" ? session.token : null;
}

/** Two text fields: Arabic and English. */
function TextPair({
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

function ChoicesEditor({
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

function ItemEditor({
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

/** A take: plays it (fetched with the sign-in), and approves it. */
function TakeRow({
  take,
  onApprove,
  busy,
}: {
  take: VoiceTake;
  onApprove: () => void;
  busy: boolean;
}) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const audio = useRef<HTMLAudioElement | null>(null);
  async function play() {
    const token = tokenNow();
    if (!token) return;
    if (!audio.current) {
      const url = await takeAudio(token, take);
      if (!url) return;
      audio.current = new Audio(url);
    }
    audio.current.currentTime = 0;
    void audio.current.play();
  }
  const heard =
    take.heardRight === null ? (
      <StatusBadge tone="neutral">{a.notChecked}</StatusBadge>
    ) : take.heardRight ? (
      <StatusBadge tone="success">{a.heardRight}</StatusBadge>
    ) : (
      <StatusBadge tone="warning">{a.notHeard}</StatusBadge>
    );
  return (
    <li className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1 md:grid-cols-[6rem_1fr_auto_auto]">
      <span className="leading-6 font-bold text-ink">
        {a.take.replace("{number}", String(take.seed))}
      </span>
      <span className="col-span-3 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1">
        {heard}
      </span>
      <Button variant="secondary" onClick={() => void play()}>
        {a.play}
      </Button>
      <Button onClick={onApprove} disabled={busy}>
        {a.approve}
      </Button>
    </li>
  );
}

function VoicePanel({ item, onApproved }: { item: ArabicItem; onApproved: () => void }) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const [takes, setTakes] = useState<VoiceTake[] | null>(null);
  const [busy, setBusy] = useState<"making" | "approving" | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const token = tokenNow();
    if (!token) return;
    let live = true;
    void listVoiceTakes(token, item.code).then((result) => {
      if (live) setTakes(result.ok ? result.data.takes : []);
    });
    return () => {
      live = false;
    };
  }, [item.code]);

  async function make() {
    const token = tokenNow();
    if (!token) return;
    setBusy("making");
    setFailed(false);
    const result = await makeVoiceTakes(token, item.code);
    setBusy(null);
    if (result.ok) setTakes(result.data.takes);
    else setFailed(true);
  }

  async function approve(seed: number) {
    const token = tokenNow();
    if (!token) return;
    setBusy("approving");
    setFailed(false);
    const result = await approveVoice(token, item.code, seed);
    setBusy(null);
    if (result.ok) onApproved();
    else setFailed(true);
  }

  return (
    <div
      className="flex flex-col gap-3 rounded-card bg-surface-muted p-3"
      aria-busy={busy !== null}
    >
      <p className={SUBTITLE}>{a.voiceIntro}</p>
      {takes === null && <Skeleton className="h-10 w-full" />}
      {takes !== null && takes.length > 0 && (
        <ul className="flex flex-col gap-2">
          {takes.map((take) => (
            <TakeRow
              key={take.seed}
              take={take}
              busy={busy !== null}
              onApprove={() => void approve(take.seed)}
            />
          ))}
        </ul>
      )}
      {failed && <AlertBanner tone="danger">{a.voiceFailed}</AlertBanner>}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => void make()} disabled={busy !== null}>
          {takes && takes.length > 0 ? a.moreTakes : a.makeTakes}
        </Button>
        {busy === "making" && <span className={SUBTITLE}>{a.making}</span>}
      </div>
    </div>
  );
}

/** One recording of a letter: choose its file, and listen to it. */
function RecordingRow({
  item,
  kind,
  onUploaded,
}: {
  item: ArabicItem;
  kind: LetterRecording;
  onUploaded: () => void;
}) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const input = useRef<HTMLInputElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const uploaded = item.recordings?.[kind] ?? false;
  const label = a.recordings[kind];

  async function upload(file: File | undefined) {
    const token = tokenNow();
    if (!file || !token) return;
    setBusy(true);
    setProblem(null);
    const result = await uploadLetterRecording(token, item.code, kind, file);
    setBusy(false);
    audio.current = null;
    if (result.ok) onUploaded();
    else if (result.error.status === 415) setProblem(a.recordings.notAudio);
    else if (result.error.status === 413) setProblem(a.recordings.tooLarge);
    else setProblem(a.recordings.failed);
  }

  async function play() {
    const token = tokenNow();
    if (!token) return;
    if (!audio.current) {
      const url = await letterRecording(token, item.code, kind);
      if (!url) return;
      audio.current = new Audio(url);
    }
    audio.current.currentTime = 0;
    void audio.current.play();
  }

  return (
    <li className="flex flex-col gap-2" aria-busy={busy}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-32 flex-1 leading-6 font-bold text-ink">{label}</span>
        <input
          ref={input}
          type="file"
          accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,.mp3,.m4a,.wav"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            void upload(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        {uploaded && (
          <Button
            variant="secondary"
            aria-label={a.recordings.playLabel.replace("{recording}", label)}
            onClick={() => void play()}
          >
            {a.play}
          </Button>
        )}
        <Button
          variant={uploaded ? "secondary" : "primary"}
          loading={busy}
          aria-label={(uploaded ? a.recordings.replaceLabel : a.recordings.uploadLabel).replace(
            "{recording}",
            label,
          )}
          onClick={() => input.current?.click()}
        >
          {uploaded ? a.recordings.replace : a.recordings.upload}
        </Button>
      </div>
      {problem && <AlertBanner tone="danger">{problem}</AlertBanner>}
    </li>
  );
}

/** One of the admin's items: its text, whether children get it, and what can be done. */
function ItemRow({
  item,
  letters,
  onEdit,
  onChanged,
}: {
  item: ArabicItem;
  letters: BuiltIn["letters"];
  onEdit: () => void;
  onChanged: () => void;
}) {
  const a = useI18n().dict.contentAdmin.add.arabicItems;
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const spoken = spokenText(item);
  const need = needOf(item);
  const mine = item.kind === "letter" ? (item.content as LetterContent) : null;
  const question = item.kind === "letterQuestion" ? (item.content as LetterQuestionContent) : null;
  const letter = question && letters.find((one) => one.code === question.letterCode);

  async function remove() {
    const token = tokenNow();
    if (!token) return;
    const result = await deleteArabicItem(token, item.code);
    if (result.ok) onChanged();
    else setProblem(result.error.kind === "conflict" ? a.inUse : a.failed);
  }

  return (
    <li className={ITEM_CARD}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone="info">{a.kinds[item.kind]}</StatusBadge>
        {need ? (
          <StatusBadge tone="warning">{a.needs[need]}</StatusBadge>
        ) : (
          <StatusBadge tone="success">{a.ready}</StatusBadge>
        )}
      </div>
      <p dir="rtl" lang="ar" className="text-xl leading-9 text-ink">
        {mine
          ? withMeaning(mine.letter, mine.name.ar)
          : (spoken ?? `${letter?.letter ?? ""} · ${question?.prompt.ar ?? ""}`)}
      </p>
      {mine && (
        <div className="flex flex-col gap-3 rounded-card bg-surface-muted p-3">
          <p className={SUBTITLE}>{a.recordings.intro}</p>
          <ul className="flex flex-col gap-3">
            {(["name", "sound"] as const).map((kind) => (
              <RecordingRow key={kind} item={item} kind={kind} onUploaded={onChanged} />
            ))}
          </ul>
        </div>
      )}
      {problem && <AlertBanner tone="danger">{problem}</AlertBanner>}
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={onEdit}>
          {a.edit}
        </Button>
        {spoken && (
          <Button variant="secondary" onClick={() => setVoiceOpen((open) => !open)}>
            {a.voice}
          </Button>
        )}
        <Button variant="secondary" onClick={() => void remove()}>
          {a.delete}
        </Button>
      </div>
      {voiceOpen && spoken && (
        <VoicePanel
          item={item}
          onApproved={() => {
            setVoiceOpen(false);
            onChanged();
          }}
        />
      )}
    </li>
  );
}

/** The app's own items, to read: they cannot change. */
function BuiltInItems({ builtIn }: { builtIn: BuiltIn }) {
  const { dict, locale } = useI18n();
  const a = dict.contentAdmin.add.arabicItems;
  const count = builtIn.letters.length + builtIn.words.length + builtIn.sentences.length;
  return (
    <details className="rounded-card border border-line p-3">
      <summary className={`cursor-pointer rounded-sm leading-6 font-bold text-ink ${FOCUS_RING}`}>
        {a.builtIn.replace("{count}", String(count))}
      </summary>
      <div className="mt-3 flex flex-col gap-3" dir="rtl" lang="ar">
        <p className="text-lg text-ink">
          {builtIn.letters.map((letter) => letter.letter).join(" ")}
        </p>
        <ul className="flex flex-wrap gap-2">
          {builtIn.words.map((word) => (
            <li key={word.code} className="rounded-button bg-surface-muted px-3 py-1 text-ink">
              {withMeaning(word.word, word.meaning[locale === "ar" ? "ar" : "en"])}
            </li>
          ))}
        </ul>
        <ul className="flex flex-col gap-1">
          {builtIn.sentences.map((sentence) => (
            <li key={sentence.sentence} className="text-ink">
              {sentence.sentence}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

/** The content admin's own letters, words, sentences and letter questions. */
export function ArabicItems() {
  const { dict } = useI18n();
  const a = dict.contentAdmin.add.arabicItems;
  const [loaded, setLoaded] = useState<Loaded | "loading" | "failed">("loading");
  const [editing, setEditing] = useState<Editing | null>(null);

  const load = useCallback(async () => {
    const token = tokenNow();
    if (!token) return;
    const result = await listArabicItems(token);
    setLoaded(result.ok ? result.data : "failed");
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  function changed() {
    setEditing(null);
    void load();
  }

  return (
    <section className={CARD} aria-label={a.title}>
      <div className="flex flex-col gap-1">
        <h2 className="text-xl leading-7 font-bold text-ink">{a.title}</h2>
        <p className={SUBTITLE}>{a.subtitle}</p>
      </div>
      {loaded === "loading" && <Skeleton className="h-24 w-full" />}
      {loaded === "failed" && (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => void load()}>
              {dict.contentAdmin.planets.retry}
            </Button>
          }
        >
          {a.loadFailed}
        </AlertBanner>
      )}
      {typeof loaded !== "string" && (
        <>
          <BuiltInItems builtIn={loaded.builtIn} />
          {editing ? (
            <ItemEditor
              key={editing.code ?? editing.kind}
              editing={editing}
              loaded={loaded}
              onCancel={() => setEditing(null)}
              onSaved={changed}
            />
          ) : (
            <div className="flex flex-wrap gap-3">
              {KINDS.map((kind) => (
                <Button
                  key={kind}
                  variant="secondary"
                  onClick={() => setEditing({ code: null, kind, content: emptyContent(kind) })}
                >
                  {a.add[kind]}
                </Button>
              ))}
            </div>
          )}
          {loaded.items.length === 0 ? (
            <p className={SUBTITLE}>{a.none}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {loaded.items.map((item) => (
                <ItemRow
                  key={item.code}
                  item={item}
                  letters={lettersOf(loaded)}
                  onEdit={() =>
                    setEditing({ code: item.code, kind: item.kind, content: item.content })
                  }
                  onChanged={changed}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
