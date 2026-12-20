// The placement test's item bank, schema v2 (docs/ai/placement-test-design.md §7):
// packages/contracts/data/placement_items.json. The AI team writes the items; this file checks them
// when the API starts. An ayah's text is never in the file: it comes from quran/referenceAyat.js.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";
import { findItem as findArabicItem, isArabicWord } from "../arabic/arabicItems.js";
import { AGE_BANDS } from "../constants/index.js";
import { findAyah } from "../quran/referenceAyat.js";
import { isPrototypeAyah } from "../validations/recitationValidation.js";

// The tracks a child is placed in, in the order of the test, and the Child field that keeps the level
export const PLACEMENT_TRACKS = Object.freeze({ arabic: "arabicLevel", quran: "quranLevel" });

const words = z.object({ ar: z.string().min(1), en: z.string().min(1) }).strict();
const code = z.string().regex(/^[A-Z0-9-]{1,40}$/);

const base = {
  code,
  ageBands: z.array(z.enum(AGE_BANDS)).min(1),
  prompt: words,
};
const answered = {
  choices: z
    .array(words.extend({ id: z.string().regex(/^[a-z]$/) }).strict())
    .min(2)
    .max(6),
  answer: z.string(),
};
const arabicText = z.string().min(1).max(60);

const itemSchema = z
  .union([
    // "Which word starts with the same letter as this word?", "Join the letters"
    z.strictObject({
      ...base,
      ...answered,
      track: z.literal("arabic"),
      kind: z.literal("choice"),
      step: z.enum(["letters", "words"]),
      difficulty: z.enum(["easy", "hard"]),
      text: arabicText,
    }),
    // "Listen. Which letter do you hear?", with a recording of the Arabic planet
    z.strictObject({
      ...base,
      ...answered,
      track: z.literal("arabic"),
      kind: z.literal("listen_choice"),
      step: z.literal("letters"),
      difficulty: z.literal("easy"),
      letterAudio: z.strictObject({
        code: z.string().refine((letter) => findArabicItem("letters", letter), {
          message: "Not a letter of arabic_items.json",
        }),
        kind: z.enum(["name", "sound"]),
      }),
    }),
    z.strictObject({
      ...base,
      track: z.literal("arabic"),
      kind: z.literal("read_word"),
      step: z.literal("reading"),
      difficulty: z.enum(["hard", "spare"]),
      expected: z.string().refine(isArabicWord, { message: "One Arabic word" }),
    }),
    // A question about an ayah, shown above the choices
    z.strictObject({
      ...base,
      ...answered,
      track: z.literal("quran"),
      kind: z.literal("choice"),
      step: z.literal("quran_circle"),
      difficulty: z.enum(["easy", "hard"]),
      ayah: z
        .strictObject({ surah: z.number().int(), ayah: z.number().int() })
        .refine(({ surah, ayah }) => findAyah(surah, ayah), {
          message: "Not in reference_quran_text.json",
        }),
    }),
  ])
  .refine((item) => !item.choices || item.choices.some(({ id }) => id === item.answer), {
    message: "The answer must be one of the choices",
  })
  .refine(
    (item) =>
      !item.choices || new Set(item.choices.map(({ id }) => id)).size === item.choices.length,
    { message: "Choice ids must be different" },
  );

// The right answer of a question about an ayah, when it is a word and not a number or one letter, must
// be one of that ayah's words as the reference text writes them (Uthmani), so the child can find it.
// NFC: a shadda and a vowel are the same letter marks in either order.
const isWord = (text) => (text.match(/\p{L}/gu) ?? []).length > 1;
const answerIsInAyah = ({ ayah, choices, answer }) => {
  const found = ayah && findAyah(ayah.surah, ayah.ayah);
  const right = choices?.find(({ id }) => id === answer);
  // An unknown ayah or a missing answer has its own message above
  if (!found || !right) return true;
  const texts = found.words.map(({ text }) => text.normalize("NFC"));
  return [right.ar, right.en].every(
    (text) => !isWord(text) || texts.includes(text.normalize("NFC")),
  );
};

const passageSchema = z
  .strictObject({
    code,
    surah: z.number().int(),
    ayat: z.array(z.number().int()).min(1).max(10),
    // The words with a qalqala, for the reviewers
    qalqala: z.array(z.string().min(1)),
    phase: z.number().int().min(1),
  })
  .refine(({ ayat }) => ayat.every((ayah, i) => ayah === ayat[0] + i), {
    message: "The ayat must follow each other",
  })
  .refine(({ surah, ayat }) => ayat.every((ayah) => isPrototypeAyah(surah, ayah)), {
    message: "Every ayah must be one of the prototype ayat",
  });

export const placementFileSchema = z
  .strictObject({
    version: z.string().min(1),
    sample: z.boolean(),
    note: z.string().optional(),
    // What the child is asked before each ayah of a passage
    readingPrompt: words,
    items: z.array(itemSchema),
    passages: z.array(passageSchema).min(1),
  })
  .refine(({ items }) => items.every(answerIsInAyah), {
    message: "The right answer must be a word of the ayah, in the Uthmani script",
  })
  .refine(
    ({ items, passages }) =>
      new Set([...items, ...passages].map((item) => item.code)).size ===
      items.length + passages.length,
    { message: "Item codes must be different" },
  )
  .refine(
    ({ items, passages }) =>
      items.every(
        ({ ayah }) =>
          !ayah || !passages.some((p) => p.surah === ayah.surah && p.ayat.includes(ayah.ayah)),
      ),
    { message: "A circle question and a passage must not share an ayah" },
  );

const require = createRequire(import.meta.url);
const FILE = path.join(
  path.dirname(require.resolve("@tibyan/contracts/package.json")),
  "data",
  "placement_items.json",
);

// A broken file stops the API at start, rather than giving children a broken test
export const PLACEMENT = Object.freeze(
  placementFileSchema.parse(JSON.parse(readFileSync(FILE, "utf8"))),
);

// Each ayah of a passage as an item of its own, read one after the other
const PASSAGES = PLACEMENT.passages.map((passage) => {
  const ayat = [];
  for (const ayah of passage.ayat) {
    ayat.push({
      code: `${passage.code}-${ayah}`,
      track: "quran",
      kind: "read_ayah",
      step: "passage",
      prompt: PLACEMENT.readingPrompt,
      ayah: { surah: passage.surah, ayah },
      words: findAyah(passage.surah, ayah).words.length,
      passage: { ayat },
    });
  }
  return { code: passage.code, ayat };
});

const BY_CODE = new Map(
  [...PLACEMENT.items, ...PASSAGES.flatMap(({ ayat }) => ayat)].map((item) => [item.code, item]),
);

/** An item of the bank, or one ayah of a passage ("QP-FALAQ-1"). */
export const findItem = (itemCode) => BY_CODE.get(itemCode);

/**
 * What a child's test is drawn from: the track's items for the age band, and the passages. Without
 * the letter recordings (`canListen` false) the listening questions are left out.
 */
export const bankFor = (track, ageBand, { canListen }) => ({
  items: PLACEMENT.items.filter(
    (item) =>
      item.track === track &&
      item.ageBands.includes(ageBand) &&
      (canListen || item.kind !== "listen_choice"),
  ),
  passages: PASSAGES,
});

/**
 * An item as the child sees it: never the answer, nor how hard it is.
 * choiceOrder: the choice ids as shuffled for this child. audioUrl: the letter's recording.
 */
export function forChild(item, { choiceOrder, audioUrl } = {}) {
  const ayah = item.ayah && findAyah(item.ayah.surah, item.ayah.ayah);
  const choices =
    item.choices && choiceOrder?.length === item.choices.length
      ? choiceOrder.map((id) => item.choices.find((choice) => choice.id === id))
      : item.choices;
  return {
    code: item.code,
    kind: item.kind,
    step: item.step,
    prompt: item.prompt,
    ...(item.text && { text: item.text }),
    ...(item.expected && { word: item.expected }),
    ...(ayah && {
      ayah: {
        surah: ayah.surah,
        ayah: ayah.ayah,
        surahName: { ar: ayah.surahNameAr, en: ayah.surahNameEn },
        text: ayah.text,
      },
    }),
    ...(audioUrl && { audioUrl }),
    ...(choices && { choices }),
  };
}
