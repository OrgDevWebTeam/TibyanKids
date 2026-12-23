// The content admin's own Arabic items (Models/ArabicItem.js), added to the app's. Children get a
// letter question at once, a word once its voice is approved, and a sentence once its voice is
// approved and its word is theirs too. The items are read when the API starts, every minute (so
// every copy of the API sees another one's change) and after each change.
import ArabicItem from "../Models/ArabicItem.js";
import { BUILT_IN, setAdminItems } from "./arabicItems.js";

const REFRESH_MS = 60 * 1000;

/** The admin items children can get. */
export function readyItems(items) {
  const words = new Set(BUILT_IN.words.map((word) => word.code));
  for (const item of items) {
    if (item.kind === "word" && item.voice) words.add(item.code);
  }
  return items.filter((item) => {
    if (item.kind === "letterQuestion") return true;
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
