// The Arabic track (BE-07): the three stages save results; words go through the AI word check
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  registerParent,
  createChild,
} from "../../helpers/api.js";
import ArabicAttempt from "../../../src/features/arabic/models/ArabicAttempt.js";
import Child from "../../../src/features/children/models/Child.js";
import { ARABIC } from "../../../src/features/arabic/services/arabicItems.js";

const result = (decision, extra = {}) => ({
  model: "faster-whisper",
  modelVersion: "test",
  decision,
  quality: "ok",
  findings: [],
  processingMs: 300,
  ...extra,
});

describe("the Arabic track (BE-07)", () => {
  let app;
  let parent;
  let other;
  let child;
  let calls;
  let nextOutcome;

  before(async () => {
    await startTestApp();
    ({ default: app } = await import("../../../src/app.js"));
    await ArabicAttempt.init();
    // A fake AI service that remembers what it was sent
    app.locals.aiClient = {
      async checkWord(request) {
        calls.push(request);
        const outcome = structuredClone(nextOutcome);
        if (outcome.result) outcome.result.attemptId = request.attemptId;
        return outcome;
      },
      async checkSentence(request) {
        return this.checkWord(request);
      },
    };
    parent = await registerParent();
    other = await registerParent();
  });
  after(stopTestApp);

  beforeEach(async () => {
    await ArabicAttempt.deleteMany({});
    calls = [];
    nextOutcome = { kind: "result", result: result("accepted") };
    child = await activeChild(parent);
  });

  async function activeChild(owner) {
    const made = await createChild(owner.token);
    await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    return made;
  }

  const base = (c = child) => `/children/${c.id}/arabic`;
  const letter = (code, clientAttemptId = randomUUID(), owner = parent) =>
    api(`${base()}/letters/${code}/complete`, {
      method: "POST",
      token: owner.token,
      body: { clientAttemptId },
    });
  const meaning = (code, choice, clientAttemptId = randomUUID()) =>
    api(`${base()}/meanings/${code}/answer`, {
      method: "POST",
      token: parent.token,
      body: { clientAttemptId, choice },
    });
  async function readWord(
    code,
    { clientAttemptId = randomUUID(), owner = parent, c = child, stage = "words" } = {},
  ) {
    const form = new FormData();
    form.set("clientAttemptId", clientAttemptId);
    form.set("audio", new Blob([Buffer.from("audio")], { type: "audio/webm" }), "w.webm");
    const res = await fetch(apiUrl(`${base(c)}/${stage}/${code}/attempts`), {
      method: "POST",
      headers: { authorization: `Bearer ${owner.token}` },
      body: form,
    });
    return { status: res.status, json: await res.json() };
  }
  const readSentence = (code, options = {}) => readWord(code, { ...options, stage: "sentences" });
  const answer = (code, choice, clientAttemptId = randomUUID(), owner = parent) =>
    api(`${base()}/questions/${code}/answer`, {
      method: "POST",
      token: owner.token,
      body: { clientAttemptId, choice },
    });
  const progress = () => api(`${base()}/progress`, { token: parent.token });

  it("lists each stage's items, without the answers to the meaning questions", async () => {
    for (const stage of ["letters", "words", "meanings", "sentences"]) {
      const res = await api(`${base()}/items?stage=${stage}`, { token: parent.token });
      assert.equal(res.status, 200);
      assert.equal(res.json.items.length, ARABIC[stage].length);
      assert.equal(res.json.sample, true);
    }
    const meanings = await api(`${base()}/items?stage=meanings`, { token: parent.token });
    assert.ok(meanings.json.items.every((q) => !("answer" in q) && q.word));
    // A sentence's gap is empty, and the word that fills it is not sent
    const sentences = await api(`${base()}/items?stage=sentences`, { token: parent.token });
    assert.deepEqual(sentences.json.items[0], {
      code: "S-BAYT",
      words: ["أَسْكُنُ", "فِي", null, "كَبِيرٍ"],
      gap: 2,
    });
    assert.equal(JSON.stringify(sentences.json).includes("بَيْتٍ"), false);
    assert.equal((await api(`${base()}/items?stage=x`, { token: parent.token })).status, 400);
    assert.equal((await api(`${base()}/items?stage[$ne]=x`, { token: parent.token })).status, 400);
  });

  it("saves a letter seen and heard, once per clientAttemptId", async () => {
    const res = await letter("L-BA", "same");
    assert.equal(res.status, 201);
    assert.equal(res.json.attempt.correct, true);
    assert.equal((await letter("L-BA", "same")).status, 200);
    assert.equal((await letter("L-TA", "same")).status, 409);
    assert.equal((await letter("L-NOPE")).status, 404);
    assert.equal(await ArabicAttempt.countDocuments({ stage: "letters" }), 1);
  });

  it("checks a meaning on the server", async () => {
    const right = await meaning("M-BAYT", "a");
    assert.equal(right.status, 201);
    assert.equal(right.json.attempt.correct, true);
    const wrong = await meaning("M-BAYT", "b");
    assert.equal(wrong.json.attempt.correct, false);
    assert.equal((await meaning("M-BAYT", "z")).status, 400);
    assert.equal((await meaning("M-BAYT", "ab")).status, 400);
  });

  it("sends a read word to the AI word check with only the attempt id and the word", async () => {
    const res = await readWord("W-QALAM");
    assert.equal(res.status, 201);
    assert.equal(res.json.messageKey, "FEEDBACK_ARABIC_WORD_CORRECT");
    assert.equal(res.json.attempt.correct, true);
    assert.equal(res.json.tries, 1);
    assert.equal("marks" in res.json, false);

    assert.equal(calls.length, 1);
    assert.deepEqual(Object.keys(calls[0]).sort(), ["attemptId", "audio", "expectedWord"]);
    assert.equal(calls[0].expectedWord, "قَلَم");
    assert.equal(calls[0].attemptId, res.json.attempt.id);
    const stored = await ArabicAttempt.findById(res.json.attempt.id).lean();
    assert.equal(stored.result.model, "faster-whisper");
    assert.equal(JSON.stringify(stored).includes("audio"), false);
  });

  it("not recognised: saved, soft message, and the tries are counted", async () => {
    nextOutcome = { kind: "result", result: result("uncertain") };
    const first = await readWord("W-BAYT");
    assert.equal(first.json.messageKey, "FEEDBACK_ARABIC_WORD_TRY_AGAIN_SOFT");
    assert.equal(first.json.attempt.correct, false);
    const second = await readWord("W-BAYT");
    assert.equal(second.json.tries, 2);
    assert.deepEqual(second.json.marks, { words: [], letters: [] });
  });

  it("marks the word's letters, and the sentence's words, that were not heard as written", async () => {
    const finding = (wordIndex, code, extra = {}) => ({
      wordIndex,
      category: code === "ERR_PRON_LETTER_SUB" ? "pronunciation" : "memorization",
      code,
      confidence: 0.6,
      wordStartMs: 0,
      wordEndMs: 0,
      messageKey: "FEEDBACK_WORD_DIFFERENT",
      ...extra,
    });
    nextOutcome = {
      kind: "result",
      result: result("uncertain", {
        findings: [finding(1, "ERR_PRON_LETTER_SUB", { letterIndexes: [3, 1] })],
      }),
    };
    const word = await readWord("W-BAYT");
    // Counted from 0, as the app shows the letters
    assert.deepEqual(word.json.marks, { words: [], letters: [0, 2] });

    await Child.updateOne({ _id: child.id }, { arabicLevel: 5 });
    nextOutcome = {
      kind: "result",
      result: result("uncertain", {
        findings: [finding(4, "ERR_MEM_OMISSION"), finding(2, "ERR_MEM_SUBSTITUTION")],
      }),
    };
    const sentence = await readSentence("S-BAYT");
    assert.deepEqual(sentence.json.marks, { words: [1, 3], letters: [] });
  });

  it("AI down: an uncertain result is saved, so the child is never stuck", async () => {
    nextOutcome = {
      kind: "fallback",
      failure: "timeout",
      result: result("uncertain", { model: "none", modelVersion: "none" }),
    };
    const res = await readWord("W-BAYT");
    assert.equal(res.status, 201);
    assert.equal(res.json.messageKey, "FEEDBACK_ARABIC_WORD_TRY_AGAIN_SOFT");
    assert.equal((await ArabicAttempt.findById(res.json.attempt.id)).aiFailure, "timeout");
  });

  it("unclear audio is a try with no result, and the same upload is the same try", async () => {
    nextOutcome = { kind: "result", result: result("uncertain", { quality: "too_noisy" }) };
    const noisy = await readWord("W-BAYT", { clientAttemptId: "noisy-1" });
    assert.deepEqual(
      [noisy.json.status, noisy.json.messageKey, noisy.json.tries],
      ["record_again", "FEEDBACK_ARABIC_WORD_AUDIO_UNCLEAR", 1],
    );
    nextOutcome = { kind: "record_again", code: "DECODE_FAILED" };
    assert.equal((await readWord("W-BAYT")).json.tries, 2);
    const again = await readWord("W-BAYT", { clientAttemptId: "noisy-1" });
    assert.deepEqual([again.json.status, again.json.tries], ["record_again", 2]);
    const saved = await ArabicAttempt.find().lean();
    assert.deepEqual(
      saved.map((a) => [a.unclear, a.correct, a.result]),
      [
        [true, false, null],
        [true, false, null],
      ],
    );
  });

  it("refuses a word already read right, or read three times", async () => {
    await readWord("W-BAYT");
    assert.equal((await readWord("W-BAYT")).status, 409);
    nextOutcome = { kind: "record_again", code: "DECODE_FAILED" };
    for (let i = 0; i < 3; i += 1) await readWord("W-QALAM");
    nextOutcome = { kind: "result", result: result("accepted") };
    assert.equal((await readWord("W-QALAM")).status, 409);
    // The refused readings never reach the AI
    assert.equal(calls.length, 4);
  });

  it("a repeated upload is the same attempt and is not checked again", async () => {
    await readWord("W-SHAMS", { clientAttemptId: "rec-1" });
    const again = await readWord("W-SHAMS", { clientAttemptId: "rec-1" });
    assert.equal(again.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(await ArabicAttempt.countDocuments(), 1);
  });

  it("the three stages show in the progress", async () => {
    await letter("L-ALIF");
    await letter("L-ALIF");
    await meaning("M-BAYT", "b");
    await meaning("M-QALAM", "b");
    nextOutcome = { kind: "result", result: result("uncertain") };
    await readWord("W-BAYT");
    nextOutcome = { kind: "result", result: result("accepted") };
    await readWord("W-BAYT");

    const { json } = await progress();
    assert.deepEqual(json.progress, {
      letters: { items: ARABIC.letters.length, done: 1, tries: 2 },
      words: { items: ARABIC.words.length, done: 1, tries: 2 },
      meanings: { items: ARABIC.meanings.length, done: 1, tries: 2 },
      sentences: { items: ARABIC.sentences.length, done: 0, tries: 0 },
    });
  });

  it("needs consent, and another family gets nothing", async () => {
    assert.equal((await letter("L-BA", randomUUID(), other)).status, 404);
    assert.equal((await readWord("W-BAYT", { owner: other })).status, 404);
    const waiting = await createChild(parent.token);
    assert.equal((await readWord("W-BAYT", { c: waiting })).status, 403);
    assert.equal(calls.length, 0);
  });

  describe("the Arabic planet's day", () => {
    const today = () => api(`${base()}/today`, { token: parent.token });
    const placeAt = (arabicLevel) => Child.updateOne({ _id: child.id }, { arabicLevel });

    it("has no level and nothing to learn before the placement test", async () => {
      const { status, json } = await today();
      assert.equal(status, 200);
      assert.equal(json.level, null);
      assert.deepEqual(json.items, []);
    });

    it("gives the first three letters to a beginner, without the file names", async () => {
      await placeAt(1);
      const { json } = await today();
      assert.equal(json.level, "letters");
      assert.deepEqual(
        json.items.map((item) => [item.code, item.letter, item.name.en, item.finished]),
        [
          ["L-ALIF", "ا", "Alif", false],
          ["L-BA", "ب", "Ba", false],
          ["L-TA", "ت", "Ta", false],
        ],
      );
      assert.equal(JSON.stringify(json).includes("01_alif"), false);
    });

    it("has no daily limit: the next letters come as soon as the set is finished, to the last", async () => {
      await placeAt(0);
      await letter("L-ALIF");
      await letter("L-BA");
      const { json } = await today();
      assert.deepEqual(
        json.items.map((item) => [item.code, item.finished]),
        [
          ["L-ALIF", true],
          ["L-BA", true],
          ["L-TA", false],
        ],
      );
      // All of the level's letters on one day
      const seen = [];
      for (;;) {
        const { items } = (await today()).json;
        if (!items.length) break;
        for (const { code, finished } of items) if (!finished) await letter(code, randomUUID());
        seen.push(...items.map((item) => item.code));
        assert.ok(seen.length <= ARABIC.letters.length);
      }
      assert.deepEqual(new Set(seen), new Set(ARABIC.letters.map(({ code }) => code)));
      const { progress } = (
        await api(`/children/${child.id}/planet-progress`, { token: parent.token })
      ).json;
      assert.deepEqual(progress.arabic, {
        completed: ARABIC.letters.length,
        total: ARABIC.letters.length,
      });
    });

    it("maps the placement level as the Quran planet does", async () => {
      await placeAt(2);
      assert.equal((await today()).json.level, "words");
      await placeAt(4);
      assert.equal((await today()).json.level, "sentences");
    });

    it("gives five words, each spelled by its letters, with its meaning question", async () => {
      await placeAt(3);
      const { json } = await today();
      assert.deepEqual(
        json.items.map((item) => item.code),
        ["W-BAYT", "W-QALAM", "W-SHAMS", "W-BAB", "W-NAHR"],
      );
      const [bayt] = json.items;
      assert.equal(bayt.word, "بَيْت");
      assert.deepEqual(
        bayt.letters.map((letter) => letter.code),
        ["L-BA", "L-YA", "L-TA"],
      );
      assert.equal(bayt.meaningQuestion.code, "M-BAYT");
      assert.equal(bayt.meaningQuestion.choices.length, 3);
      assert.equal(JSON.stringify(json).includes("answer"), false);
      assert.deepEqual([bayt.tries, bayt.finished], [0, false]);
    });

    it("finishes a word read right, or read three times, and then moves on", async () => {
      await placeAt(2);
      await readWord("W-BAYT");
      nextOutcome = { kind: "result", result: result("uncertain") };
      for (let i = 0; i < 2; i += 1) await readWord("W-QALAM");
      for (let i = 0; i < 3; i += 1) await readWord("W-SHAMS");
      const { json } = await today();
      assert.deepEqual(
        json.items.map((item) => [item.code, item.tries, item.finished]),
        [
          ["W-BAYT", 1, true],
          ["W-QALAM", 2, false],
          ["W-SHAMS", 3, true],
          ["W-BAB", 0, false],
          ["W-NAHR", 0, false],
        ],
      );

      // The set's last words: the next set comes the same day
      nextOutcome = { kind: "result", result: result("accepted") };
      for (const word of ["W-QALAM", "W-BAB", "W-NAHR"]) await readWord(word);
      const next = (await today()).json.items;
      assert.equal(next.length, 5);
      assert.equal(
        next.some((item) => item.finished || item.code === "W-NAHR"),
        false,
      );
    });

    it("gives five sentences, each with its gap question among three of the day's words", async () => {
      await placeAt(4);
      const { json } = await today();
      assert.equal(json.level, "sentences");
      assert.deepEqual(
        json.items.map((item) => item.code),
        ["S-BAYT", "S-QALAM", "S-SHAMS", "S-BAB", "S-NAHR"],
      );
      const [bayt, , , , nahr] = json.items;
      assert.deepEqual(bayt.words, ["أَسْكُنُ", "فِي", null, "كَبِيرٍ"]);
      assert.equal(bayt.question.code, "Q-GAP-BAYT");
      assert.equal(bayt.question.prompt.ar, "اختر الكلمة التي تكمل الجملة");
      assert.deepEqual(
        bayt.question.choices.map((choice) => [choice.id, choice.ar]),
        [
          ["W-BAYT", "بَيْت"],
          ["W-QALAM", "قَلَم"],
          ["W-SHAMS", "شَمْس"],
        ],
      );
      // Round the end of the day's words, in the day's order
      assert.deepEqual(
        nahr.question.choices.map((choice) => choice.id),
        ["W-BAYT", "W-QALAM", "W-NAHR"],
      );
      // Not read yet: neither the whole sentence nor what it means (they give the gap away)
      assert.equal("sentence" in bayt || "en" in bayt, false);
      assert.deepEqual([bayt.tries, bayt.finished], [0, false]);
    });

    it("finishes a sentence read right, or read three times, and shows it whole once read", async () => {
      await placeAt(5);
      await readSentence("S-BAYT");
      nextOutcome = { kind: "result", result: result("uncertain") };
      for (let i = 0; i < 3; i += 1) await readSentence("S-QALAM");
      const { json } = await today();
      assert.deepEqual(
        json.items.slice(0, 3).map((item) => [item.code, item.tries, item.finished]),
        [
          ["S-BAYT", 1, true],
          ["S-QALAM", 3, true],
          ["S-SHAMS", 0, false],
        ],
      );
      assert.deepEqual(
        [json.items[0].sentence, json.items[0].en],
        ["أَسْكُنُ فِي بَيْتٍ كَبِيرٍ", "I live in a big house."],
      );
    });

    it("is not given to another family", async () => {
      const res = await api(`${base()}/today`, { token: other.token });
      assert.equal(res.status, 404);
    });

    it("asks which letter is heard, among today's letters, without the answer", async () => {
      await placeAt(0);
      const { json } = await today();
      const [question] = json.items[1].questions;
      assert.equal(question.code, "Q-HEAR-BA");
      assert.equal(question.prompt.en, "Listen… which letter do you hear?");
      assert.deepEqual(
        question.choices.map((choice) => [choice.id, choice.ar]),
        [
          ["L-ALIF", "حرف الألف ا"],
          ["L-BA", "حرف الباء ب"],
          ["L-TA", "حرف التاء ت"],
        ],
      );
      assert.equal(JSON.stringify(json).includes("answer"), false);
      // Without LETTER_AUDIO_DIR the letters have no sound
      assert.equal(question.audioUrl, undefined);
      assert.equal(json.items[1].audioUrl, undefined);
    });

    it("speaks to a girl in her own words", async () => {
      await placeAt(0);
      await Child.updateOne({ _id: child.id }, { gender: "female" });
      const { json } = await today();
      assert.equal(json.items[0].questions[0].prompt.ar, "استمعي… أي حرف تسمعين؟");
    });

    it("fills the last day's choices with the letters before it", async () => {
      await placeAt(0);
      const { familyId, _id: childId } = await Child.findById(child.id);
      const learnt = ARABIC.letters.slice(0, -1).map((item, index) => ({
        familyId,
        childId,
        stage: "letters",
        itemCode: item.code,
        clientAttemptId: `old-${index}`,
        correct: true,
        createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000),
      }));
      await ArabicAttempt.collection.insertMany(learnt);
      const { json } = await today();
      assert.deepEqual(
        json.items.map((item) => item.code),
        ["L-YA"],
      );
      assert.deepEqual(
        json.items[0].questions[0].choices.map((choice) => choice.id),
        ["L-HA", "L-WAW", "L-YA"],
      );
    });
  });

  describe("a letter's question: which letter do you hear?", () => {
    it("marks the letter whose sound played as right, and rewards it once", async () => {
      const wrong = await answer("Q-HEAR-BA", "L-TA");
      assert.equal(wrong.status, 201);
      assert.equal(wrong.json.attempt.correct, false);
      assert.equal(wrong.json.attempt.choice, "L-TA");
      const right = await answer("Q-HEAR-BA", "L-BA");
      assert.equal(right.json.attempt.correct, true);
      assert.equal(right.json.reward.xp > 0, true);
      assert.equal((await answer("Q-HEAR-BA", "L-BA")).json.reward.xp, 0);
      assert.equal(await ArabicAttempt.countDocuments({ stage: "questions" }), 3);
    });

    it("is one step for one clientAttemptId", async () => {
      assert.equal((await answer("Q-HEAR-BA", "L-BA", "same")).status, 201);
      assert.equal((await answer("Q-HEAR-BA", "L-BA", "same")).status, 200);
      assert.equal((await answer("Q-HEAR-TA", "L-TA", "same")).status, 409);
    });

    it("refuses an unknown question or a choice that is not a letter", async () => {
      assert.equal((await answer("Q-HEAR-NOPE", "L-BA")).status, 404);
      assert.equal((await answer("L-BA", "L-BA")).status, 404);
      assert.equal((await answer("Q-HEAR-BA", "L-NOPE")).status, 400);
      assert.equal((await answer("Q-HEAR-BA", "b")).status, 400);
    });

    it("is not given to another family", async () => {
      assert.equal((await answer("Q-HEAR-BA", "L-BA", randomUUID(), other)).status, 404);
    });
  });

  describe("a sentence: which word fills the gap, then read it aloud", () => {
    it("marks the sentence's word as right, and only then gives the whole sentence", async () => {
      const wrong = await answer("Q-GAP-BAYT", "W-QALAM");
      assert.equal(wrong.status, 201);
      assert.equal(wrong.json.attempt.correct, false);
      assert.equal("filled" in wrong.json, false);
      const right = await answer("Q-GAP-BAYT", "W-BAYT", "same");
      assert.equal(right.json.attempt.correct, true);
      assert.deepEqual(right.json.filled, {
        sentence: "أَسْكُنُ فِي بَيْتٍ كَبِيرٍ",
        en: "I live in a big house.",
      });
      assert.equal(right.json.reward.xp > 0, true);
      // The same answer again gives the same sentence
      const again = await answer("Q-GAP-BAYT", "W-BAYT", "same");
      assert.equal(again.status, 200);
      assert.equal(again.json.filled.sentence, "أَسْكُنُ فِي بَيْتٍ كَبِيرٍ");
    });

    it("refuses an unknown sentence or a choice that is not a word", async () => {
      assert.equal((await answer("Q-GAP-NOPE", "W-BAYT")).status, 404);
      assert.equal((await answer("Q-GAP-BAYT", "L-BA")).status, 400);
      assert.equal((await answer("Q-GAP-BAYT", "W-NOPE")).status, 400);
      assert.equal((await answer("Q-HEAR-BA", "W-BAYT")).status, 400);
    });

    it("sends the read sentence to the AI sentence check with only the attempt id", async () => {
      const res = await readSentence("S-KITAB");
      assert.equal(res.status, 201);
      assert.equal(res.json.attempt.stage, "sentences");
      assert.equal(res.json.attempt.correct, true);
      assert.equal(res.json.tries, 1);
      assert.deepEqual(Object.keys(calls[0]).sort(), ["attemptId", "audio", "expectedSentence"]);
      assert.equal(calls[0].expectedSentence, "أَقْرَأُ كِتَابًا مُفِيدًا");
      assert.equal(calls[0].attemptId, res.json.attempt.id);
    });

    it("unclear audio is a try, and another family gets nothing", async () => {
      nextOutcome = { kind: "record_again", code: "DECODE_FAILED" };
      const unclear = await readSentence("S-BAYT");
      assert.deepEqual(
        [unclear.status, unclear.json.status, unclear.json.tries],
        [200, "record_again", 1],
      );
      assert.equal(await ArabicAttempt.countDocuments({ stage: "sentences", unclear: true }), 1);
      assert.equal((await readSentence("S-BAYT", { owner: other })).status, 404);
      assert.equal((await readSentence("S-NOPE")).status, 404);
    });
  });
});
