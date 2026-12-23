// The content admin's own Arabic items (docs/contracts/arabic-items.md): words with their meaning
// question, sentences with their gap, and questions after a letter. The app's own items are shown
// and cannot change. An item is checked with the whole content before it is saved.
import mongoose from "mongoose";
import ArabicAttempt from "../Models/ArabicAttempt.js";
import ArabicItem from "../Models/ArabicItem.js";
import ArabicPlan from "../Models/ArabicPlan.js";
import { loadArabicContent, readyItems } from "../arabic/arabicContent.js";
import { BUILT_IN, contentProblems } from "../arabic/arabicItems.js";
import AppError from "../utils/AppError.js";
import { recordAudit } from "../utils/audit.js";
import { invalidInput } from "../middlewares/validate.js";
import { CONTENT_OF_KIND } from "../validations/arabicItemValidation.js";

const PREFIX = { word: "W", sentence: "S", letterQuestion: "Q" };
// What children read aloud: changing it needs the voice again, and is refused once it is used
const SPOKEN = { word: "word", sentence: "sentence" };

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

/** Where an item is used: in a plan's days, or by a child's attempt. */
async function usesOf(code) {
  const [inPlan, attempted] = await Promise.all([
    ArabicPlan.exists({ days: { $elemMatch: { $elemMatch: { $eq: code } } } }),
    ArabicAttempt.exists({ itemCode: { $in: [code, `M-${code.slice(2)}`] } }),
  ]);
  return { inPlan: Boolean(inPlan), attempted: Boolean(attempted) };
}

/** Answers the saved item and reloads the content children get. */
async function saved(req, res, status, item, action) {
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

/** POST /content/arabic-items: a new word, sentence or letter question. */
export async function createArabicItem(req, res) {
  const { kind } = req.body;
  const content = contentOf(kind, req.body.content, res);
  if (!content) return;
  const others = await ArabicItem.find().lean();
  const item = { code: newCode(kind), kind, content };
  checkContent([...others, item]);
  const made = await ArabicItem.create({ ...item, updatedBy: req.user._id });
  await saved(req, res, 201, made.toObject(), "arabic_item.saved");
}

/** The admin item in the address, or a 404 (the app's own items cannot change). */
async function itemOf(req) {
  const item = await ArabicItem.findOne({ code: String(req.params.code) }).lean();
  if (!item) throw new AppError(404, "Not one of your Arabic items");
  return item;
}

/**
 * PUT /content/arabic-items/:code: the item's new content. A new spoken text needs its voice again,
 * and cannot change once the item is in a plan or a child read it.
 */
export async function updateArabicItem(req, res) {
  const item = await itemOf(req);
  const content = contentOf(item.kind, req.body.content, res);
  if (!content) return;
  const spoken = SPOKEN[item.kind];
  const newText = spoken && content[spoken] !== item.content[spoken];
  if (newText) {
    const { inPlan, attempted } = await usesOf(item.code);
    if (inPlan) throw new AppError(409, "Take it out of the plans first: children are taught it");
    if (attempted) throw new AppError(409, "Children have read it: write a new item instead");
  }
  const others = await ArabicItem.find({ code: { $ne: item.code } }).lean();
  checkContent([...others, { ...item, content }]);
  const update = { content, updatedBy: req.user._id, ...(newText ? { voice: null } : {}) };
  const changed = await ArabicItem.findOneAndUpdate(
    { code: item.code },
    { $set: update },
    {
      returnDocument: "after",
    },
  ).lean();
  await saved(req, res, 200, changed, "arabic_item.saved");
}

/** DELETE /content/arabic-items/:code: only an item no plan, sentence or child uses. */
export async function deleteArabicItem(req, res) {
  const item = await itemOf(req);
  const { inPlan, attempted } = await usesOf(item.code);
  if (inPlan) throw new AppError(409, "Take it out of the plans first");
  if (attempted) throw new AppError(409, "Children have used it, so it stays");
  if (item.kind === "word" && (await ArabicItem.exists({ "content.wordCode": item.code }))) {
    throw new AppError(409, "A sentence fills its gap with this word");
  }
  await ArabicItem.deleteOne({ _id: item._id });
  await recordAudit({
    actor: req.user,
    action: "arabic_item.deleted",
    target: { type: "ArabicItem", id: item._id },
    meta: { field: item.code },
  });
  await loadArabicContent();
  res.status(200).json({ status: "success" });
}
