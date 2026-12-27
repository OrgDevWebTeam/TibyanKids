import {
  PLACEMENT_AGE_BANDS,
  PLACEMENT_CODE,
  READING_PROMPT_CODE,
  type BankProblem,
  type Choice,
  type PassageBody,
  type PlacementAgeBand,
  type PlacementBody,
  type PlacementType,
  type PlacementVersion,
  type QuestionBody,
  type Words,
} from "@/features/content/api/placement-items-api";

// The placement item editor's form (docs/contracts/placement-items.md): one form for every kind of
// item, the body the API saves made from it, and what is missing before it is saved. A missing
// field's key is its path in the body ("choices.1.ar"), the same as the API's errors without
// "body.", so both show on the same field.

/** What the editor makes: each kind of question, a passage, and the reading prompt. */
export const EDITOR_KINDS = [
  "arabic_choice",
  "arabic_listen",
  "arabic_read",
  "quran_circle",
  "passage",
  "reading_prompt",
] as const;
export type EditorKind = (typeof EDITOR_KINDS)[number];

export const MIN_CHOICES = 2;
export const MAX_CHOICES = 6;

export type PlacementForm = {
  kind: EditorKind;
  code: string;
  ageBands: PlacementAgeBand[];
  prompt: Words;
  /** An Arabic choice question's step: letters or words. */
  step: "letters" | "words";
  difficulty: "easy" | "hard" | "spare";
  /** The word or letters an Arabic choice question is about. */
  text: string;
  choices: Choice[];
  /** The id of the right choice. */
  answer: string;
  /** Each choice is the same in both languages: the English is the Arabic. */
  sameChoices: boolean;
  /** A listening question's letter and what is heard: its name or its sound. */
  letter: string;
  letterKind: "name" | "sound";
  expected: string;
  /** A circle question's ayah, "surah:ayah". */
  ayah: string;
  /** A passage. */
  surah: number | null;
  ayat: number[];
  qalqala: string[];
  phase: number;
};

/** The item's type for the API. */
export const typeOf = (kind: EditorKind): PlacementType =>
  kind === "passage" ? "passage" : kind === "reading_prompt" ? "reading_prompt" : "question";

/** Whether this kind has choices. */
export const hasChoices = (kind: EditorKind) =>
  kind === "arabic_choice" || kind === "arabic_listen" || kind === "quran_circle";

/** The difficulties a kind may have, the first being a new item's. */
export const DIFFICULTIES: Record<EditorKind, PlacementForm["difficulty"][]> = {
  arabic_choice: ["easy", "hard"],
  arabic_listen: ["easy"],
  arabic_read: ["hard", "spare"],
  quran_circle: ["easy", "hard"],
  passage: [],
  reading_prompt: [],
};

/** The letter of a choice: a, b, c. */
const choiceId = (index: number) => String.fromCharCode(97 + index);
/** So many empty choices. */
const blankChoices = (count: number): Choice[] =>
  Array.from({ length: count }, (_, i) => ({ id: choiceId(i), ar: "", en: "" }));

/** A new item of a kind: empty, for every age band. */
export function emptyForm(kind: EditorKind): PlacementForm {
  return {
    kind,
    code: kind === "reading_prompt" ? READING_PROMPT_CODE : "",
    ageBands: [...PLACEMENT_AGE_BANDS],
    prompt: { ar: "", en: "" },
    step: "letters",
    difficulty: DIFFICULTIES[kind][0] ?? "easy",
    text: "",
    choices: hasChoices(kind) ? blankChoices(4) : [],
    answer: "",
    sameChoices: kind !== "quran_circle",
    letter: "",
    letterKind: "sound",
    expected: "",
    ayah: "",
    surah: null,
    ayat: [],
    qalqala: [],
    phase: 1,
  };
}

/** The editor's kind of a saved item. */
export function kindOf(type: PlacementType, body: PlacementBody): EditorKind {
  if (type !== "question") return type;
  const question = body as QuestionBody;
  if (question.track === "quran") return "quran_circle";
  if (question.kind === "listen_choice") return "arabic_listen";
  if (question.kind === "read_word") return "arabic_read";
  return "arabic_choice";
}

/** The form of a saved version. */
export function formOf(version: Pick<PlacementVersion, "type" | "code" | "body">): PlacementForm {
  const kind = kindOf(version.type, version.body);
  const form = { ...emptyForm(kind), code: version.code, choices: [] as Choice[] };
  if (kind === "reading_prompt") {
    const words = version.body as Words;
    return { ...form, prompt: { ar: words.ar, en: words.en } };
  }
  if (kind === "passage") {
    const passage = version.body as PassageBody;
    return {
      ...form,
      surah: passage.surah,
      ayat: [...passage.ayat],
      qalqala: [...passage.qalqala],
      phase: passage.phase,
    };
  }
  const question = version.body as QuestionBody;
  const choices = (question.choices ?? []).map(({ id, ar, en }) => ({ id, ar, en }));
  return {
    ...form,
    ageBands: [...question.ageBands],
    prompt: { ar: question.prompt.ar, en: question.prompt.en },
    step: question.step === "words" ? "words" : "letters",
    difficulty: question.difficulty,
    text: question.text ?? "",
    choices,
    answer: question.answer ?? "",
    sameChoices: choices.length > 0 && choices.every(({ ar, en }) => ar === en),
    letter: question.letterAudio?.code ?? "",
    letterKind: question.letterAudio?.kind ?? "sound",
    expected: question.expected ?? "",
    ayah: question.ayah ? `${question.ayah.surah}:${question.ayah.ayah}` : "",
  };
}

/** Both languages without spaces around them. */
const trimmed = ({ ar, en }: Words): Words => ({ ar: ar.trim(), en: en.trim() });

/** The choices as saved: trimmed, lettered a, b, c in their order, the English copied if the same. */
function savedChoices(form: PlacementForm): Choice[] {
  return form.choices.map((choice, i) => {
    const ar = choice.ar.trim();
    return { id: choiceId(i), ar, en: form.sameChoices ? ar : choice.en.trim() };
  });
}

/** The body the API saves, made from the form. */
export function bodyOf(form: PlacementForm): PlacementBody {
  if (form.kind === "reading_prompt") return trimmed(form.prompt);
  if (form.kind === "passage") {
    return {
      surah: form.surah ?? 0,
      ayat: [...form.ayat].sort((a, b) => a - b),
      qalqala: form.qalqala,
      phase: form.phase,
    };
  }
  const common = {
    ageBands: PLACEMENT_AGE_BANDS.filter((band) => form.ageBands.includes(band)),
    prompt: trimmed(form.prompt),
  };
  const choices = savedChoices(form);
  const answer = form.choices.findIndex(({ id }) => id === form.answer);
  const answered = { choices, answer: answer < 0 ? "" : choiceId(answer) };

  switch (form.kind) {
    case "arabic_choice":
      return {
        track: "arabic",
        kind: "choice",
        step: form.step,
        difficulty: form.difficulty,
        ...common,
        text: form.text.trim(),
        ...answered,
      };
    case "arabic_listen":
      return {
        track: "arabic",
        kind: "listen_choice",
        step: "letters",
        difficulty: "easy",
        ...common,
        letterAudio: { code: form.letter, kind: form.letterKind },
        ...answered,
      };
    case "arabic_read":
      return {
        track: "arabic",
        kind: "read_word",
        step: "reading",
        difficulty: form.difficulty,
        ...common,
        expected: form.expected.trim(),
      };
    case "quran_circle": {
      const [surah, ayah] = form.ayah.split(":").map(Number);
      return {
        track: "quran",
        kind: "choice",
        step: "quran_circle",
        difficulty: form.difficulty,
        ...common,
        ...(form.ayah ? { ayah: { surah: surah!, ayah: ayah! } } : {}),
        ...answered,
      };
    }
  }
}

/** Ayat that follow each other, with none missing. */
export const consecutive = (ayat: readonly number[]) => {
  const sorted = [...ayat].sort((a, b) => a - b);
  return sorted.every((ayah, i) => ayah === sorted[0]! + i);
};

/** What must be written before it is saved; the API checks the rest. */
export function missingFields(form: PlacementForm, { isNew }: { isNew: boolean }): string[] {
  const missing: string[] = [];
  if (isNew && !PLACEMENT_CODE.test(form.code.trim())) missing.push("code");
  if (form.kind === "passage") {
    if (!form.surah) missing.push("surah");
    if (!form.ayat.length || !consecutive(form.ayat)) missing.push("ayat");
    if (!Number.isInteger(form.phase) || form.phase < 1) missing.push("phase");
    return missing;
  }
  // The reading prompt's body is the words themselves
  const promptAt = form.kind === "reading_prompt" ? "" : "prompt.";
  for (const side of ["ar", "en"] as const) {
    if (!form.prompt[side].trim()) missing.push(promptAt + side);
  }
  if (form.kind === "reading_prompt") return missing;

  if (!form.ageBands.length) missing.push("ageBands");
  if (form.kind === "arabic_choice" && !form.text.trim()) missing.push("text");
  if (form.kind === "arabic_listen" && !form.letter) missing.push("letterAudio.code");
  if (form.kind === "arabic_read" && !form.expected.trim()) missing.push("expected");
  if (form.kind === "quran_circle" && !form.ayah) missing.push("ayah");
  if (hasChoices(form.kind)) {
    form.choices.forEach((choice, i) => {
      if (!choice.ar.trim()) missing.push(`choices.${i}.ar`);
      if (!form.sameChoices && !choice.en.trim()) missing.push(`choices.${i}.en`);
    });
    if (form.choices.length < MIN_CHOICES) missing.push("choices");
    if (!form.choices.some(({ id }) => id === form.answer)) missing.push("answer");
  }
  return missing;
}

/** The choices with one more, a new id for it. */
export function withChoice(choices: readonly Choice[]): Choice[] {
  if (choices.length >= MAX_CHOICES) return [...choices];
  const used = new Set(choices.map(({ id }) => id));
  let index = 0;
  while (used.has(choiceId(index))) index += 1;
  return [...choices, { id: choiceId(index), ar: "", en: "" }];
}

/** The choices without the one at `index`. The answer stays on the same choice, or is cleared. */
export function withoutChoice(form: PlacementForm, index: number): Partial<PlacementForm> {
  const removed = form.choices[index];
  if (!removed || form.choices.length <= MIN_CHOICES) return {};
  return {
    choices: form.choices.filter((_, i) => i !== index),
    answer: removed.id === form.answer ? "" : form.answer,
  };
}

/** A 400's errors, with their keys as the form's: "body." taken off. */
export const formErrors = (errors: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(errors).map(([field, message]) => [field.replace(/^body\./, ""), message]),
  );

/** The words of a problem from the dictionary, with its numbers and codes put in. */
export function problemText(
  problem: BankProblem,
  words: Record<string, string>,
  ageBand: (band: string) => string,
  /** What a `too_few` lacks: "Arabic words", "hard Quran questions". */
  what: (problem: BankProblem) => string,
): string {
  const template = words[problem.code];
  if (!template) return problem.message;
  const values: Record<string, string> = {
    item: problem.itemCode ?? "",
    field: problem.field ?? "",
    codes: (problem.codes ?? []).join(", "),
    surah: String(problem.surah ?? ""),
    ayah: String(problem.ayah ?? ""),
    ageBand: problem.ageBand ? ageBand(problem.ageBand) : "",
    what: problem.step ? what(problem) : "",
    need: String(problem.need ?? ""),
    have: String(problem.have ?? ""),
  };
  // A passage missing has no step to count, only the passage
  if (problem.code === "too_few" && !problem.step) return words.no_passage ?? problem.message;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}
