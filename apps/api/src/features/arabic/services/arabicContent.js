// The content admin's own Arabic items (features/arabic/models/ArabicItem.js), added to the app's. Children get a
// letter once its name and its sound are recorded, a letter question with its letter, a word once its
// voice is approved and its letters are theirs, and a sentence once its voice is approved and its word
// is theirs too. The items are read when the API starts, every minute (so
// every copy of the API sees another one's change) and after each change.
import ArabicItem from "../models/ArabicItem.js";
import { BUILT_IN, setAdminItems } from "./arabicItems.js";

const REFRESH_MS = 60 * 1000;

/** The admin items children can get. */
export function readyItems(items) {
  const mine = items.filter((item) => item.kind === "letter");
  const recorded = mine.filter(({ recordings }) => recordings?.name && recordings?.sound);
  const letters = new Set([...BUILT_IN.letters, ...recorded].map((letter) => letter.code));
  // The admin's letters without their recordings: a word with one of them waits for it
  const missing = mine
    .filter((letter) => !letters.has(letter.code))
    .map(({ content }) => content.letter)
    // Two letters written as one (لا) are never in a word's spelling
    .filter((letter) => letter.length === 1);
  const words = new Set(BUILT_IN.words.map((word) => word.code));
  for (const { kind, voice, code, content } of items) {
    if (kind === "word" && voice && !missing.some((letter) => content.word.includes(letter))) {
      words.add(code);
    }
  }
  return items.filter((item) => {
    if (item.kind === "letter") return letters.has(item.code);
    if (item.kind === "letterQuestion") return letters.has(item.content.letterCode);
    if (item.kind === "word") return words.has(item.code);
    return Boolean(item.voice) && words.has(item.content.wordCode);
  });
}

/** Reads the admin items and gives children the ready ones. */
export async function loadArabicContent() {
  const items = await ArabicItem.find().sort({ createdAt: 1 }).lean();
  setAdminItems(readyItems(items));
}

/** Loads them now, then every minute. */
export async function startArabicContent() {
  await loadArabicContent();
  setInterval(() => {
    loadArabicContent().catch((error) => console.error("Arabic content:", error.message));
  }, REFRESH_MS).unref();
}
