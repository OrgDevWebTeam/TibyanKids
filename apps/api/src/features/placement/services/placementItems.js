// The placement test's item bank, schema v2 (docs/ai/placement-test-design.md §7). The bank children
// get is in the database (placementBank.js, docs/contracts/placement-items.md), and
// packages/contracts/data/placement_items.json is its seed, release 1. The schemas here check every
// item when it is saved, the seed when the API starts, and a whole bank before it is released. An
// ayah's text is never in an item: it comes from features/quran/services/referenceAyat.js.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { findAyah } from "../../quran/services/referenceAyat.js";
import { placementFileSchema } from "./placementFile.js";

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
