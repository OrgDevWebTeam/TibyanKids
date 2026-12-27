// The placement test's item bank, schema v2 (docs/ai/placement-test-design.md §7). The bank children
// get is in the database (placementBank.js, docs/contracts/placement-items.md), and
// packages/contracts/data/placement_items.json is its seed, release 1. The schemas here check every
// item when it is saved, the seed when the API starts, and a whole bank before it is released. An
// ayah's text is never in an item: it comes from features/quran/services/referenceAyat.js.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";
import { findItem as findArabicItem, isArabicWord } from "../../arabic/services/arabicItems.js";
import { AGE_BANDS } from "../../../shared/constants.js";
import { findAyah } from "../../quran/services/referenceAyat.js";
import { isAppAyah } from "../../quran/validation/recitationValidation.js";

// The tracks a child is placed in, in the order of the test, and the Child field that keeps the level
export const PLACEMENT_TRACKS = Object.freeze({ arabic: "arabicLevel", quran: "quranLevel" });

/** What the bank holds: questions, passages read ayah by ayah, and the prompt read before each ayah. */
export const PLACEMENT_ITEM_TYPES = Object.freeze(["question", "passage", "reading_prompt"]);

export const PLACEMENT_CODE = /^[A-Z0-9-]{1,40}$/;

/** The code of the one reading prompt. */
export const READING_PROMPT_CODE = "READING-PROMPT";

const words = z.object({ ar: z.string().min(1), en: z.string().min(1) }).strict();
const code = z.string().regex(PLACEMENT_CODE);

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

// A question with choices: its answer is one of them, and no two have the same id
const withChoices = (schema) =>
  schema
    .refine((item) => item.choices.some(({ id }) => id === item.answer), {
      message: "The answer must be one of the choices",
      path: ["answer"],
    })
    .refine((item) => new Set(item.choices.map(({ id }) => id)).size === item.choices.length, {
      message: "Choice ids must be different",
      path: ["choices"],
    });

// The right answer of a question about an ayah, when it is a word and not a number or one letter, must
// be one of that ayah's words as the reference text writes them (Uthmani), so the child can find it.
// NFC: a shadda and a vowel are the same letter marks in either order.
const isWord = (text) => (text.match(/\p{L}/gu) ?? []).length > 1;
const answerIsInAyah = ({ ayah, choices, answer }) => {
  const found = ayah && findAyah(ayah.surah, ayah.ayah);
  const right = choices?.find(({ id }) => id === answer);
  // An unknown ayah or a missing answer has its own message
  if (!found || !right) return true;
  const texts = found.words.map(({ text }) => text.normalize("NFC"));
  return [right.ar, right.en].every(
    (text) => !isWord(text) || texts.includes(text.normalize("NFC")),
  );
};

// One schema for each kind of question, chosen by its track and kind
const QUESTIONS = {
  // "Which word starts with the same letter as this word?", "Join the letters"
  "arabic:choice": withChoices(
    z.strictObject({
      ...base,
      ...answered,
      track: z.literal("arabic"),
      kind: z.literal("choice"),
      step: z.enum(["letters", "words"]),
      difficulty: z.enum(["easy", "hard"]),
      text: arabicText,
    }),
  ),
  // "Listen. Which letter do you hear?", with a recording of the Arabic planet
  "arabic:listen_choice": withChoices(
    z.strictObject({
      ...base,
      ...answered,
      track: z.literal("arabic"),
      kind: z.literal("listen_choice"),
      step: z.literal("letters"),
      difficulty: z.literal("easy"),
      letterAudio: z.strictObject({
        code: z.string().refine((letter) => findArabicItem("letters", letter)?.audio, {
          message: "Not a letter of arabic_items.json with a recording",
        }),
        kind: z.enum(["name", "sound"]),
      }),
    }),
  ),
  "arabic:read_word": z.strictObject({
    ...base,
    track: z.literal("arabic"),
    kind: z.literal("read_word"),
    step: z.literal("reading"),
    difficulty: z.enum(["hard", "spare"]),
    expected: z.string().refine(isArabicWord, { message: "One Arabic word" }),
  }),
  // A question about an ayah, shown above the choices
  "quran:choice": withChoices(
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
  ).refine(answerIsInAyah, {
    message: "The right answer must be a word of the ayah, in the Uthmani script",
    path: ["answer"],
  }),
};

const itemSchema = z.unknown().superRefine((item, ctx) => {
  const schema = QUESTIONS[`${item?.track}:${item?.kind}`];
  if (!schema) {
    ctx.addIssue({
      code: "custom",
      message: `Not a kind of question: ${Object.keys(QUESTIONS).join(", ")} (track:kind)`,
      path: ["kind"],
    });
    return;
  }
  for (const { path: at, message } of schema.safeParse(item).error?.issues ?? []) {
    ctx.addIssue({ code: "custom", message, path: at });
  }
});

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
    path: ["ayat"],
  })
  .refine(({ surah, ayat }) => ayat.every((ayah) => isAppAyah(surah, ayah)), {
    message: "Every ayah must be one of the prototype ayat",
    path: ["ayat"],
  });

/** The code of each ayah of a passage, as the test asks it ("QP-FALAQ-1"). */
const ayahCodes = ({ code: passage, ayat }) => ayat.map((ayah) => `${passage}-${ayah}`);

/** The codes used twice in a bank: an item's, a passage's, or one ayah of a passage's. */
export function sameCodes(items, passages) {
  const seen = new Set();
  const twice = new Set();
  const codes = [
    ...items.map((item) => item.code),
    ...passages.flatMap((passage) => [passage.code, ...ayahCodes(passage)]),
  ];
  for (const one of codes) {
    if (seen.has(one)) twice.add(one);
    seen.add(one);
  }
  return [...twice];
}

/** The ayat both a circle question and a passage use: { question, passage, surah, ayah }. */
export function sharedAyat(items, passages) {
  const shared = [];
  for (const { code: question, ayah } of items) {
    if (!ayah) continue;
    for (const passage of passages) {
      if (passage.surah === ayah.surah && passage.ayat.includes(ayah.ayah)) {
        shared.push({ question, passage: passage.code, surah: ayah.surah, ayah: ayah.ayah });
      }
    }
  }
  return shared;
}

// An approval given outside the app (docs/contracts/placement-items.md)
const signOff = z.strictObject({
  by: z.string().min(1),
  method: z.string().min(1),
  recordedBy: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const placementFileSchema = z
  .strictObject({
    version: z.string().min(1),
    sample: z.boolean(),
    note: z.string().optional(),
    signOff: signOff.optional(),
    // What the child is asked before each ayah of a passage
    readingPrompt: words,
    items: z.array(itemSchema),
    passages: z.array(passageSchema).min(1),
  })
  .refine(({ items, passages }) => !sameCodes(items, passages).length, {
    message: "Item codes must be different",
  })
  .refine(({ items, passages }) => !sharedAyat(items, passages).length, {
    message: "A circle question and a passage must not share an ayah",
  });

// --- One item, as the content team saves it -------------------------------------------------------

const issuesOf = (result) =>
  result.success ? [] : result.error.issues.map(({ path: at, message }) => ({ path: at, message }));

/**
 * What is wrong with one item, as { path, message } with the path inside its body; an empty list when
 * nothing is. The body is the item as placement_items.json writes it, without its code.
 */
export function itemIssues(type, itemCode, body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return [{ path: [], message: "The item must be an object" }];
  }
  if (type === "reading_prompt") return issuesOf(words.safeParse(body));
  if (Object.hasOwn(body, "code")) {
    return [{ path: ["code"], message: "The code is not part of the body" }];
  }
  const schema = type === "passage" ? passageSchema : itemSchema;
  return issuesOf(schema.safeParse({ code: itemCode, ...body }));
}

/** What the lists filter an item by, read from its body. A passage is read in every age band. */
export function itemFacts(type, body) {
  if (type === "question") {
    return {
      track: body.track,
      kind: body.kind,
      step: body.step,
      difficulty: body.difficulty,
      ageBands: body.ageBands,
      ayat: body.ayah ? [{ surah: body.ayah.surah, ayah: body.ayah.ayah }] : undefined,
    };
  }
  return {
    track: "quran",
    kind: type,
    step: "passage",
    difficulty: undefined,
    ageBands: [...AGE_BANDS],
    ayat: type === "passage" ? body.ayat.map((ayah) => ({ surah: body.surah, ayah })) : undefined,
  };
}

// --- A bank, as the test reads it -----------------------------------------------------------------

/**
 * A bank the test can draw from: its questions, and each passage as one item per ayah. `id` and
 * `number` are its release's (placementBank.js); the seed file has neither.
 */
export function buildBank({ id = null, number = null, readingPrompt, items, passages }) {
  const read = passages.map((passage) => {
    const ayat = [];
    for (const ayah of passage.ayat) {
      ayat.push({
        code: `${passage.code}-${ayah}`,
        track: "quran",
        kind: "read_ayah",
        step: "passage",
        prompt: readingPrompt,
        ayah: { surah: passage.surah, ayah },
        words: findAyah(passage.surah, ayah)?.words.length ?? 0,
        passage: { ayat },
      });
    }
    return { code: passage.code, ayat };
  });
  const byCode = new Map(
    [...items, ...read.flatMap(({ ayat }) => ayat)].map((item) => [item.code, item]),
  );
  return Object.freeze({ id, number, readingPrompt, items, passages: read, byCode });
}

const require = createRequire(import.meta.url);
const FILE = path.join(
  path.dirname(require.resolve("@tibyan/contracts/package.json")),
  "data",
  "placement_items.json",
);

// The seed. A broken file stops the API at start, rather than seeding a broken test.
export const PLACEMENT = Object.freeze(
  placementFileSchema.parse(JSON.parse(readFileSync(FILE, "utf8"))),
);

/** The seed as a bank: release 1 holds the same items. */
export const SEED = buildBank(PLACEMENT);

/** An item of a bank, or one ayah of a passage ("QP-FALAQ-1"). */
export const findItem = (bank, itemCode) => bank.byCode.get(itemCode);

/**
 * What a child's test is drawn from: the track's items for the age band, and the passages. Without
 * the letter recordings (`canListen` false) the listening questions are left out.
 */
export const bankFor = (bank, track, ageBand, { canListen }) => ({
  items: bank.items.filter(
    (item) =>
      item.track === track &&
      item.ageBands.includes(ageBand) &&
      (canListen || item.kind !== "listen_choice"),
  ),
  passages: bank.passages,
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
