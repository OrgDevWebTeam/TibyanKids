// The content admin's own Arabic items (docs/contracts/arabic-items.md): letters, words with their meaning
// question, sentences with their gap, and questions after a letter. The app's own items are shown
// and cannot change. An item is checked with the whole content before it is saved.
import mongoose from "mongoose";
import ArabicAttempt from "../models/ArabicAttempt.js";
import ArabicItem from "../models/ArabicItem.js";
import LetterRecording from "../models/LetterRecording.js";
import { loadArabicContent, readyItems } from "../services/arabicContent.js";
import { BUILT_IN, contentProblems } from "../services/arabicItems.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { CONTENT_OF_KIND } from "../validation/arabicItemValidation.js";

const PREFIX = { letter: "L", word: "W", sentence: "S", letterQuestion: "Q" };
// What children hear or read aloud: changing it needs its recordings or its voice again, and is
// refused once a child used it
const SPOKEN = { letter: "letter", word: "word", sentence: "sentence" };

/** A new code for an item of this kind: its letter and a unique id (W-6650A1B2C3D4E5F601234567). */
const newCode = (kind) =>
  `${PREFIX[kind]}-${new mongoose.Types.ObjectId().toString().toUpperCase()}`;

/** An admin item as the content admin sees it. */
function show(item, ready) {
  return {
    code: item.code,
    kind: item.kind,
    content: item.content,
    voice: item.voice ? { text: item.voice.text, approvedAt: item.voice.approvedAt } : null,
    ...(item.kind === "letter"
      ? {
          recordings: {
            name: Boolean(item.recordings?.name),
            sound: Boolean(item.recordings?.sound),
          },
        }
      : {}),
    ready: ready.has(item.code),
    updatedAt: item.updatedAt,
  };
}

/** The app's own items, to read and to choose from (a sentence's word, a question's letter). */
const builtIn = () => ({
  letters: BUILT_IN.letters.map(({ code, letter, name }) => ({ code, letter, name })),
  words: BUILT_IN.words.map(({ code, word, meaning }) => ({ code, word, meaning })),
  sentences: BUILT_IN.sentences.map(({ code, sentence, gap, wordCode, en }) => ({
    code,
    sentence,
    gap,
    wordCode,
    en,
  })),
});

/** GET /content/arabic-items: the app's items and the admin's, each with whether children get it. */
export async function listArabicItems(req, res) {
  const items = await ArabicItem.find().sort({ createdAt: 1 }).lean();
  const ready = new Set(readyItems(items).map((item) => item.code));
  res.status(200).json({
    status: "success",
    builtIn: builtIn(),
    items: items.map((item) => show(item, ready)),
  });
}

/** The item's content in its kind's format, or a 400 answer was sent (null). */
function contentOf(kind, content, res) {
  const parsed = CONTENT_OF_KIND[kind].safeParse(content);
  if (!parsed.success) {
    invalidInput(
      res,
      parsed.error.issues.map((issue) => ({ ...issue, path: ["content", ...issue.path] })),
    );
    return null;
  }
  return parsed.data;
}

/** Throws a 400 naming what does not fit, if the content with `items` is not valid. */
function checkContent(items) {
  const problems = contentProblems(items);
  if (problems.length > 0) throw new AppError(400, problems.join("; "));
}

/** Whether a child used the item, its meaning question or "Which letter do you hear?" about it. */
const wasUsed = async (code) =>
  Boolean(
    await ArabicAttempt.exists({
      itemCode: { $in: [code, `M-${code.slice(2)}`, `Q-HEAR-${code.slice(2)}`] },
    }),
  );

/** Answers the saved item and reloads the content children get. */
export async function showSaved(req, res, status, item, action) {
  await recordAudit({
    actor: req.user,
    action,
    target: { type: "ArabicItem", id: item._id },
    meta: { field: item.code },
  });
  await loadArabicContent();
  const items = await ArabicItem.find().lean();
  const ready = new Set(readyItems(items).map((one) => one.code));
  res.status(status).json({ status: "success", item: show(item, ready) });
}

/** POST /content/arabic-items: a new letter, word, sentence or letter question. */
export async function createArabicItem(req, res) {
  const { kind } = req.body;
  const content = contentOf(kind, req.body.content, res);
  if (!content) return;
  const others = await ArabicItem.find().lean();
  const item = { code: newCode(kind), kind, content };
  checkContent([...others, item]);
  const made = await ArabicItem.create({ ...item, updatedBy: req.user._id });
  await showSaved(req, res, 201, made.toObject(), "arabic_item.saved");
}

/** The admin item in the address, or a 404 (the app's own items cannot change). */
async function itemOf(req) {
  const item = await ArabicItem.findOne({ code: String(req.params.code) }).lean();
  if (!item) throw new AppError(404, "Not one of your Arabic items");
  return item;
}

/**
 * PUT /content/arabic-items/:code: the item's new content. A new spoken text needs its voice again,
 * and cannot change once a child read it. The same for a letter and its recordings.
 */
export async function updateArabicItem(req, res) {
  const item = await itemOf(req);
  const content = contentOf(item.kind, req.body.content, res);
  if (!content) return;
  const spoken = SPOKEN[item.kind];
  const newText = spoken && content[spoken] !== item.content[spoken];
  if (newText && (await wasUsed(item.code))) {
    throw new AppError(409, "Children have used it: write a new item instead");
  }
  const others = await ArabicItem.find({ code: { $ne: item.code } }).lean();
  checkContent([...others, { ...item, content }]);
  const update = {
    content,
    updatedBy: req.user._id,
    ...(newText ? { voice: null, recordings: { name: null, sound: null } } : {}),
  };
  const changed = await ArabicItem.findOneAndUpdate(
    { code: item.code },
    { $set: update },
    {
      returnDocument: "after",
    },
  ).lean();
  if (newText && item.kind === "letter") await LetterRecording.deleteMany({ code: item.code });
  await showSaved(req, res, 200, changed, "arabic_item.saved");
}

/** DELETE /content/arabic-items/:code: only an item no other item and no child uses. */
export async function deleteArabicItem(req, res) {
  const item = await itemOf(req);
  if (await wasUsed(item.code)) throw new AppError(409, "Children have used it, so it stays");
  if (item.kind === "word" && (await ArabicItem.exists({ "content.wordCode": item.code }))) {
    throw new AppError(409, "A sentence fills its gap with this word");
  }
  if (item.kind === "letter") {
    if (await ArabicItem.exists({ "content.letterCode": item.code })) {
      throw new AppError(409, "A question is about this letter");
    }
    const others = await ArabicItem.find({ code: { $ne: item.code } }).lean();
    if (contentProblems(others).length > 0) throw new AppError(409, "A word has this letter");
  }
  await ArabicItem.deleteOne({ _id: item._id });
  if (item.kind === "letter") await LetterRecording.deleteMany({ code: item.code });
  await recordAudit({
    actor: req.user,
    action: "arabic_item.deleted",
    target: { type: "ArabicItem", id: item._id },
    meta: { field: item.code },
  });
  await loadArabicContent();
  res.status(200).json({ status: "success" });
}
