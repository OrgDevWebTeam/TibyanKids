// The content admin's own Arabic items (docs/contracts/arabic-items.md): checked with the app's
// content, given to children once ready, and kept once a plan or a child uses them.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, makeStaff, registerParent } from "../helpers/api.js";
import ArabicAttempt from "../../src/Models/ArabicAttempt.js";
import ArabicItem from "../../src/Models/ArabicItem.js";
import ArabicPlan from "../../src/Models/ArabicPlan.js";
import AuditEvent from "../../src/Models/AuditEvent.js";
import { loadArabicContent } from "../../src/arabic/arabicContent.js";
import { ARABIC, findItem, itemsForApp } from "../../src/arabic/arabicItems.js";

const WORD = {
  word: "سَمَك",
  meaning: { ar: "يعيش في الماء", en: "fish" },
  question: {
    choices: [
      { id: "a", ar: "يعيش في الماء", en: "fish" },
      { id: "b", ar: "نكتب به", en: "pen" },
    ],
    answer: "a",
  },
};
const sentenceOf = (wordCode) => ({
  sentence: "أَكَلْتُ سَمَكًا",
  gap: 1,
  wordCode,
  en: "I ate fish.",
});
const QUESTION = {
  letterCode: "L-BA",
  prompt: { ar: "أين النقطة؟", en: "Where is the dot?" },
  choices: [
    { id: "a", ar: "تحت", en: "Below" },
    { id: "b", ar: "فوق", en: "Above" },
  ],
  answer: "a",
};

describe("Arabic items", () => {
  let admin;
  const add = (kind, content, token = admin.token) =>
    api("/content/arabic-items", { method: "POST", token, body: { kind, content } });
  const change = (code, content) =>
    api(`/content/arabic-items/${code}`, { method: "PUT", token: admin.token, body: { content } });
  const remove = (code) =>
    api(`/content/arabic-items/${code}`, { method: "DELETE", token: admin.token });
  const approveVoice = async (code, text) => {
    const voice = { file: `${code}.wav`, text, approvedAt: new Date(), approvedBy: admin.id };
    await ArabicItem.updateOne({ code }, { $set: { voice } });
    await loadArabicContent();
  };

  before(async () => {
    await startTestApp();
    admin = await makeStaff("content_admin");
    admin.id = new mongoose.Types.ObjectId();
  });
  after(stopTestApp);
  beforeEach(async () => {
    await Promise.all([
      ArabicItem.deleteMany({}),
      ArabicPlan.deleteMany({}),
      ArabicAttempt.deleteMany({}),
    ]);
    await loadArabicContent();
  });

  it("is for staff only", async () => {
    const parent = await registerParent();
    assert.equal((await api("/content/arabic-items", { token: parent.token })).status, 403);
    assert.equal((await add("word", WORD, parent.token)).status, 403);
  });

  it("lists the app's own items to read and choose from", async () => {
    const res = await api("/content/arabic-items", { token: admin.token });
    assert.equal(res.status, 200);
    assert.equal(res.json.builtIn.letters.length, 28);
    assert.equal(res.json.builtIn.words.length, 20);
    assert.equal(res.json.builtIn.sentences.length, 20);
    assert.deepEqual(res.json.items, []);
  });

  it("gives children a word only once its voice is approved", async () => {
    const res = await add("word", WORD);
    assert.equal(res.status, 201);
    const { code } = res.json.item;
    assert.match(code, /^W-[0-9A-F]{24}$/);
    assert.equal(res.json.item.ready, false);
    assert.equal(findItem("words", code), undefined);

    await approveVoice(code, WORD.word);
    assert.equal(findItem("words", code).word, WORD.word);
    assert.equal(findItem("meanings", `M-${code.slice(2)}`).wordCode, code);
    assert.equal(ARABIC.words.length, 21);

    const audit = await AuditEvent.findOne({ action: "arabic_item.saved" }).lean();
    assert.equal(audit.meta.field, code);
  });

  it("gives children a sentence once its voice and its word are theirs", async () => {
    const word = (await add("word", WORD)).json.item.code;
    const sentence = (await add("sentence", sentenceOf(word))).json.item.code;
    await approveVoice(sentence, sentenceOf(word).sentence);
    assert.equal(findItem("sentences", sentence), undefined);
    await approveVoice(word, WORD.word);
    assert.equal(findItem("sentences", sentence).wordCode, word);
  });

  it("asks a letter question at once, inside its letter", async () => {
    const res = await add("letterQuestion", QUESTION);
    assert.equal(res.json.item.ready, true);
    const ba = itemsForApp("letters").find((letter) => letter.code === "L-BA");
    assert.deepEqual(ba.questions.at(-1), {
      code: res.json.item.code,
      prompt: QUESTION.prompt,
      choices: QUESTION.choices,
    });
    assert.equal(findItem("questions", res.json.item.code).answer, "a");
  });

  it("refuses content that does not fit the app's", async () => {
    // ة is not one of the 28 letters
    const notALetter = await add("word", { ...WORD, word: "شَجَرَة" });
    assert.equal(notALetter.status, 400);
    assert.match(notALetter.json.message, /no letter ة/);
    const gap = await add("sentence", { ...sentenceOf("W-BAYT"), gap: 0 });
    assert.match(gap.json.message, /the gap is not W-BAYT/);
    const noWord = await add("sentence", sentenceOf("W-NOPE"));
    assert.match(noWord.json.message, /unknown word W-NOPE/);
    const wrongAnswer = await add("word", { ...WORD, question: { ...WORD.question, answer: "c" } });
    assert.match(wrongAnswer.json.message, /answer must be one of the choices/);
    const extra = await add("word", { ...WORD, colour: "red" });
    assert.equal(extra.status, 400);
    assert.equal(await ArabicItem.countDocuments(), 0);
  });

  it("asks for the voice again when a word's text changes, until children use it", async () => {
    const { code } = (await add("word", WORD)).json.item;
    await approveVoice(code, WORD.word);
    const meaning = await change(code, { ...WORD, meaning: { ar: "حيوان", en: "a fish" } });
    assert.equal(meaning.json.item.voice.text, WORD.word);
    const text = await change(code, { ...WORD, word: "قَمَر" });
    assert.equal(text.json.item.voice, null);
    assert.equal(findItem("words", code), undefined);

    await approveVoice(code, "قَمَر");
    await ArabicPlan.create({
      level: "intermediate",
      days: [["W-BAYT", "W-QALAM", code]],
      updatedBy: admin.id,
    });
    assert.equal((await change(code, WORD)).status, 409);
  });

  it("keeps an item a plan, a sentence or a child uses", async () => {
    const word = (await add("word", WORD)).json.item.code;
    const sentence = (await add("sentence", sentenceOf(word))).json.item.code;
    assert.equal((await remove(word)).status, 409);
    assert.equal((await remove(sentence)).status, 200);

    await ArabicAttempt.collection.insertOne({ stage: "words", itemCode: word });
    assert.equal((await remove(word)).status, 409);
    assert.equal((await remove("W-BAYT")).status, 404);
    const deleted = await AuditEvent.countDocuments({ action: "arabic_item.deleted" });
    assert.equal(deleted, 1);
  });
});
