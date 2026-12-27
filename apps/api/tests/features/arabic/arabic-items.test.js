// The content admin's own Arabic items (docs/contracts/arabic-items.md): checked with the app's
// content, given to children once ready, and kept once another item or a child uses them.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  createChild,
  makeStaff,
  registerParent,
} from "../../helpers/api.js";
import Child from "../../../src/features/children/models/Child.js";
import ArabicAttempt from "../../../src/features/arabic/models/ArabicAttempt.js";
import ArabicItem from "../../../src/features/arabic/models/ArabicItem.js";
import LetterRecording from "../../../src/features/arabic/models/LetterRecording.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import { loadArabicContent } from "../../../src/features/arabic/services/arabicContent.js";
import {
  ARABIC,
  findItem,
  itemsForApp,
} from "../../../src/features/arabic/services/arabicItems.js";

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

const HAMZA = { letter: "ء", name: { ar: "همزة", en: "Hamza" } };
const TA = { letter: "ة", name: { ar: "تاء مربوطة", en: "Ta marbuta" } };

describe("Arabic items", () => {
  let admin;
  const add = (kind, content, token = admin.token) =>
    api("/content/arabic-items", { method: "POST", token, body: { kind, content } });
  const change = (code, content) =>
    api(`/content/arabic-items/${code}`, { method: "PUT", token: admin.token, body: { content } });
  const remove = (code) =>
    api(`/content/arabic-items/${code}`, { method: "DELETE", token: admin.token });
  const record = (code, kind, { type = "audio/mpeg", token = admin.token, bytes = kind } = {}) => {
    const body = new FormData();
    body.set("audio", new Blob([bytes], { type }), "letter.mp3");
    return fetch(apiUrl(`/content/arabic-items/${code}/recordings/${kind}`), {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}` },
      body,
    });
  };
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
      LetterRecording.deleteMany({}),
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

  it("teaches a new letter after the others, once its name and its sound are recorded", async () => {
    const res = await add("letter", HAMZA);
    assert.equal(res.status, 201);
    const { code, ready, recordings } = res.json.item;
    assert.match(code, /^L-[0-9A-F]{24}$/);
    assert.deepEqual([ready, recordings], [false, { name: false, sound: false }]);

    assert.equal((await record(code, "name")).status, 200);
    assert.equal(findItem("letters", code), undefined);
    assert.equal((await fetch(apiUrl(`/arabic/letters/${code}/name`))).status, 404);
    const both = await (await record(code, "sound")).json();
    assert.equal(both.item.ready, true);
    assert.equal(ARABIC.letters.at(-1).code, code);

    // The child hears it without a sign-in, whole or in part
    const sound = await fetch(apiUrl(`/arabic/letters/${code}/sound`));
    assert.equal(sound.headers.get("content-type"), "audio/mpeg");
    assert.equal(await sound.text(), "sound");
    const part = await fetch(apiUrl(`/arabic/letters/${code}/sound`), {
      headers: { Range: "bytes=1-2" },
    });
    assert.deepEqual([part.status, await part.text()], [206, "ou"]);

    // It is in the child's day, with its own sound in its question
    const parent = await registerParent();
    const child = await createChild(parent.token);
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });
    await Child.updateOne({ _id: child.id }, { arabicLevel: 0 });
    const letters = ARABIC.letters.map((letter) => letter.code);
    const order = await api("/content/arabic-levels/beginner/order", {
      method: "PUT",
      token: admin.token,
      body: { items: [code, ...letters.slice(0, -1)] },
    });
    assert.equal(order.status, 200);
    const today = await api(`/children/${child.id}/arabic/today`, { token: parent.token });
    const [first] = today.json.items;
    assert.deepEqual([first.letter, first.name], [HAMZA.letter, HAMZA.name]);
    assert.equal(first.nameAudioUrl, `/api/v1/arabic/letters/${code}/name`);
    assert.equal(first.questions[0].audioUrl, `/api/v1/arabic/letters/${code}/sound`);
    const traced = await api(`/children/${child.id}/arabic/letters/${code}/complete`, {
      method: "POST",
      token: parent.token,
      body: { clientAttemptId: "00000000-0000-4000-8000-000000000001" },
    });
    assert.equal(traced.status, 201);

    // A child learnt it: its name can still be corrected, but it stays the same letter
    assert.equal((await change(code, TA)).status, 409);
    assert.equal((await remove(code)).status, 409);
    const renamed = await change(code, { ...HAMZA, name: { ar: "الهمزة", en: "Hamza" } });
    assert.equal(renamed.json.item.ready, true);
  });

  it("refuses a letter that is there already or is not one, and a file that is not audio", async () => {
    assert.match((await add("letter", { ...HAMZA, letter: "ب" })).json.message, /already there/);
    for (const letter of ["b", "ـ", "َ", "بيت", ""]) {
      assert.equal((await add("letter", { ...HAMZA, letter })).status, 400, letter);
    }
    const { code } = (await add("letter", HAMZA)).json.item;
    assert.equal((await add("letter", HAMZA)).status, 400);
    assert.equal((await record(code, "name", { type: "text/html" })).status, 415);
    assert.equal((await record(code, "name", { bytes: "x".repeat(1024 * 1024 + 1) })).status, 413);
    assert.equal((await record(code, "song")).status, 404);
    assert.equal((await record("L-BA", "name")).status, 404);
    const parent = await registerParent();
    assert.equal((await record(code, "name", { token: parent.token })).status, 403);
    assert.equal(await LetterRecording.countDocuments(), 0);
  });

  it("lets words use a new letter, and keeps the letter while one does", async () => {
    const tree = { word: "شَجَرَة", meaning: { ar: "نبات كبير", en: "tree" } };
    assert.equal((await add("word", tree)).status, 400);
    const ta = (await add("letter", TA)).json.item.code;
    const word = (await add("word", tree)).json.item.code;
    await approveVoice(word, tree.word);
    assert.equal(findItem("words", word), undefined);
    await record(ta, "name");
    await record(ta, "sound");
    assert.equal(findItem("words", word).word, tree.word);

    assert.equal((await remove(ta)).status, 409);
    assert.equal((await change(ta, HAMZA)).status, 400);
    assert.equal((await remove(word)).status, 200);
    // Another letter needs its own recordings
    const changed = await change(ta, HAMZA);
    assert.deepEqual(changed.json.item.recordings, { name: false, sound: false });
    assert.equal(await LetterRecording.countDocuments(), 0);

    const question = await add("letterQuestion", { ...QUESTION, letterCode: ta });
    assert.equal(question.json.item.ready, false);
    assert.equal((await remove(ta)).status, 409);
    await remove(question.json.item.code);
    assert.equal((await remove(ta)).status, 200);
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
    await ArabicAttempt.collection.insertOne({ stage: "words", itemCode: code });
    assert.equal((await change(code, WORD)).status, 409);
  });

  it("keeps an item a sentence or a child uses", async () => {
    const word = (await add("word", WORD)).json.item.code;
    const sentence = (await add("sentence", sentenceOf(word))).json.item.code;
    assert.equal((await remove(word)).status, 409);
    assert.equal((await remove(sentence)).status, 200);

    await ArabicAttempt.collection.insertOne({ stage: "words", itemCode: word });
    assert.equal((await remove(word)).status, 409);
    assert.equal((await remove("W-BAYT")).status, 404);
    const deleted = await AuditEvent.countDocuments({
      action: "arabic_item.deleted",
      "meta.field": { $in: [word, sentence] },
    });
    assert.equal(deleted, 1);
  });
});
