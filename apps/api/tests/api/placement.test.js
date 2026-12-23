// The placement test, led by the API (docs/ai/placement-test-design.md). Its rules are in
// tests/placement/placementFlow.test.js.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../helpers/api.js";
import {
  answerItem,
  readItem,
  rightChoice,
  startTrack,
  takeTrack,
  wrongChoice,
} from "../helpers/placement.js";
import ArabicAttempt from "../../src/Models/ArabicAttempt.js";
import Assessment from "../../src/Models/Assessment.js";
import Child from "../../src/Models/Child.js";
import Competency from "../../src/Models/Competency.js";
import EvidenceEvent from "../../src/Models/EvidenceEvent.js";
import QuranAttempt from "../../src/Models/QuranAttempt.js";
import PlacementBank from "../../src/Models/PlacementBank.js";
import PlacementItem from "../../src/Models/PlacementItem.js";
import { PLACEMENT, placementFileSchema } from "../../src/placement/placementItems.js";

// Many children read aloud here, all from one address
process.env.UPLOAD_RATE_LIMIT = "1000";

const year = new Date().getFullYear();
const finding = (code, wordIndex = 0, confidence = 0.99) => ({
  wordIndex,
  category: "memorization",
  code,
  confidence,
  wordStartMs: 0,
  wordEndMs: 1,
  messageKey: "SECRET-TRANSCRIPT",
});
const result = (decision, findings = [], extra = {}) => ({
  kind: "result",
  result: {
    model: "test",
    modelVersion: "1",
    decision,
    quality: "ok",
    findings,
    processingMs: 1,
    ...extra,
  },
});
const ACCEPTED = result("accepted");
const AGAIN = { kind: "record_again", code: "EMPTY_AUDIO" };
const FALLBACK = { ...result("uncertain"), kind: "fallback", failure: "timeout" };

describe("the placement test (BE-05)", () => {
  let parent;
  let other;
  let calls;
  let outcomes; // what the fake AI says next, then ACCEPTED

  before(async () => {
    await startTestApp();
    const { default: app } = await import("../../src/app.js");
    const reply = (kind) => async (request) => {
      calls.push({ kind, ...request });
      const outcome = structuredClone(outcomes.shift() ?? ACCEPTED);
      if (outcome.result) outcome.result.attemptId = request.attemptId;
      return outcome;
    };
    app.locals.aiClient = { checkWord: reply("word"), analyzeRecitation: reply("ayah") };
    await Assessment.init();
    parent = await registerParent();
    other = await registerParent();
    await Competency.create({ domain: "quran", code: "Q-1", name: { ar: "أ", en: "One" } });
  });
  after(stopTestApp);
  beforeEach(() => {
    calls = [];
    outcomes = [];
  });

  const consent = (childId, status) =>
    api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId, status, policyVersion: "v1" },
    });

  // A child with consent, 9 years old by default
  async function activeChild(overrides = {}) {
    const child = await createChild(parent.token, overrides);
    assert.equal((await consent(child.id, "granted")).status, 201);
    return child;
  }

  const start = (child, track, token = parent.token) => startTrack(child.id, track, token);
  const take = (child, track, options) => takeTrack(child.id, track, parent.token, options);
  const answer = (child, id, code, choice, token = parent.token) =>
    answerItem(child.id, id, code, choice, token);
  const read = (child, id, code, options) => readItem(child.id, id, code, parent.token, options);
  const saved = (id) => Assessment.findById(id).lean();
  const listed = async (child) =>
    (await api(`/children/${child.id}/placement`, { token: parent.token })).json.tracks;

  /** Answers the questions of a track until something is read aloud. */
  async function untilReading(child, track, choose) {
    let { placement } = (await start(child, track)).json;
    while (placement.item.choices) {
      const { code } = placement.item;
      ({ placement } = (await answer(child, placement.id, code, choose(placement.item))).json);
    }
    return { child, placement };
  }

  /** A child of this Arabic level whose Quran part waits for the passage's first ayah. */
  async function atPassage({ right = true, arabicLevel = 4 } = {}) {
    const child = await activeChild({ arabicLevel });
    await Assessment.create({
      familyId: (await Child.findById(child.id)).familyId,
      childId: child.id,
      domain: "arabic",
      status: "completed",
      level: arabicLevel,
    });
    const at = await untilReading(child, "quran", ({ code }) =>
      right ? rightChoice(code) : wrongChoice(code),
    );
    assert.equal(at.placement.item.kind, "read_ayah");
    return at;
  }

  /** A child whose Arabic part waits for a word: one blending item right, one wrong. */
  async function atWord() {
    let words = 0;
    const at = await untilReading(await activeChild(), "arabic", ({ code, step }) => {
      if (step === "words") words += 1;
      return words === 2 ? wrongChoice(code) : rightChoice(code);
    });
    assert.equal(at.placement.item.kind, "read_word");
    return at;
  }

  /** Reads the rest of the passage, with the outcomes the test set. */
  async function readAll(child, placement) {
    let res = { json: { placement } };
    while (res.json.placement.item) {
      res = await read(child, placement.id, res.json.placement.item.code);
      assert.equal(res.status, 200, JSON.stringify(res.json));
    }
    return res;
  }

  it("gives one item, with its choices shuffled and no answer, rule or level", async () => {
    const child = await activeChild();
    const res = await start(child, "arabic");
    assert.equal(res.status, 201);
    const { placement } = res.json;
    assert.deepEqual(Object.keys(placement).sort(), ["id", "item", "status", "track"]);
    const keys = ["choices", "code", "kind", "prompt", "step", "text"];
    assert.deepEqual(Object.keys(placement.item).sort(), keys);
    assert.deepEqual(
      placement.item.choices.map(({ id }) => id),
      (await saved(placement.id)).items[0].choiceOrder,
    );

    // Nor in a later item, or at the end of the part
    const { res: end, items } = await take(child, "arabic");
    for (const item of items) {
      assert.ok(!("answer" in item) && !("difficulty" in item), item.code);
    }
    assert.deepEqual(Object.keys(end.json.placement).sort(), ["id", "next", "status", "track"]);
    assert.equal(end.json.placement.next, "quran");
  });

  it("goes from the Arabic part to the Quran part, then gives one level by name", async () => {
    const child = await activeChild();
    const arabic = await take(child, "arabic");
    assert.deepEqual(
      arabic.items.map(({ step }) => step),
      ["letters", "words", "words"],
    );
    // No level before the end, in the list of tracks either
    assert.deepEqual(
      (await listed(child)).map(({ track, status, level }) => [track, status, level]),
      [
        ["arabic", "completed", undefined],
        ["quran", "not_started", undefined],
      ],
    );

    const quran = await take(child, "quran");
    const steps = quran.items.map(({ step }) => step);
    assert.deepEqual(steps.slice(0, 3), ["quran_circle", "quran_circle", "passage"]);
    assert.equal(calls.length, steps.length - 2);

    const { placement, reward } = quran.res.json;
    assert.deepEqual([placement.next, placement.level], [null, "advanced"]);
    assert.equal(reward.xp, 10);
    const placed = await Child.findById(child.id);
    assert.deepEqual([placed.arabicLevel, placed.quranLevel, placed.level], [4, 4, "advanced"]);
    assert.deepEqual(
      (await listed(child)).map(({ level }) => level),
      [4, 4],
    );
  });

  it("starts at the lower of the two levels", async () => {
    const child = await activeChild();
    await take(child, "arabic", { right: ({ step }) => step === "letters" });
    const { res } = await take(child, "quran");
    const placed = await Child.findById(child.id);
    assert.deepEqual([placed.arabicLevel, placed.quranLevel], [2, 4]);
    assert.equal(res.json.placement.level, "intermediate");
  });

  it("a child who cannot read letters has two questions, and reads one ayah", async () => {
    const child = await activeChild();
    const arabic = await take(child, "arabic", { right: () => false });
    assert.deepEqual(
      arabic.items.map(({ step }) => step),
      ["letters", "letters"],
    );
    assert.equal((await saved(arabic.res.json.placement.id)).score, 0);

    const quran = await take(child, "quran", { right: () => false });
    assert.deepEqual(
      quran.items.map(({ step }) => step),
      ["quran_circle", "quran_circle", "passage"],
    );
    // The one ayah was read well: a level of its own, not a provisional one
    const { level, provisional } = await saved(quran.res.json.placement.id);
    assert.deepEqual([level, provisional], [4, false]);
    assert.equal(quran.res.json.placement.level, "beginner");
  });

  it("shows an ayah's text from the reference text, above a question and to read", async () => {
    const child = await activeChild({ arabicLevel: 4 });
    const { items } = await take(child, "quran");
    for (const { ayah, choices, seconds } of items) {
      assert.ok(ayah.text && ayah.surahName.ar && ayah.surahName.en);
      assert.equal(seconds, choices ? undefined : 60);
    }
  });

  describe("a resumed test", () => {
    it("gives the same item in the same order", async () => {
      const child = await activeChild();
      const one = await start(child, "arabic");
      for (let i = 0; i < 3; i += 1) {
        const again = await start(child, "arabic");
        assert.equal(again.status, 200);
        assert.deepEqual(again.json.placement, one.json.placement);
      }
    });

    it("starts again when its questions are no longer in the bank", async () => {
      const child = await activeChild();
      const { placement } = (await start(child, "arabic")).json;
      await Assessment.updateOne(
        { _id: placement.id },
        { $set: { "items.0.itemCode": "SAMPLE-1" } },
      );
      assert.equal((await answer(child, placement.id, "SAMPLE-1", "a")).status, 409);
      const again = await start(child, "arabic");
      assert.equal(again.status, 201);
      assert.notEqual(again.json.placement.id, placement.id);
      assert.equal((await saved(placement.id)).status, "abandoned");
    });

    it("two starts at the same moment open one test", async () => {
      const child = await activeChild();
      const all = await Promise.all([start(child, "arabic"), start(child, "arabic")]);
      assert.deepEqual(all[0].json.placement, all[1].json.placement);
      assert.ok(all[0].json.placement.item);
    });
  });

  describe("an answer", () => {
    it("sent many times counts once, and gives the open item", async () => {
      const child = await activeChild();
      const { placement } = (await start(child, "arabic")).json;
      const { code } = placement.item;
      const all = await Promise.all(
        Array.from({ length: 4 }, () => answer(child, placement.id, code, rightChoice(code))),
      );
      for (const { status, json } of all) {
        assert.equal(status, 200);
        assert.equal(json.placement.item.step, "words");
        assert.deepEqual(json.placement, all[0].json.placement);
      }
      assert.equal((await saved(placement.id)).items.length, 2);
    });

    it("finishes the test only once, when sent many times at once", async () => {
      const child = await activeChild();
      let { placement } = (await start(child, "arabic")).json;
      const wrong = () =>
        answer(child, placement.id, placement.item.code, wrongChoice(placement.item.code));
      ({ placement } = (await wrong()).json);
      const all = await Promise.all(Array.from({ length: 5 }, wrong));
      assert.equal(all.filter(({ status }) => status === 200).length, 1);
      assert.equal(all.filter(({ status }) => status === 409).length, 4);
    });

    it("must be for an item of the test, and one of its choices", async () => {
      const child = await activeChild();
      const { placement } = (await start(child, "arabic")).json;
      const { code } = placement.item;
      for (const body of [
        { code, choice: "z" },
        { code: "QC-E-1", choice: "a" },
        { code: { $ne: "" }, choice: "a" },
        { code, choice: "a", extra: 1 },
        { code },
        // The old body, with every answer at once
        { answers: [{ code, choice: "a" }] },
      ]) {
        const res = await api(`/children/${child.id}/placement/${placement.id}/answers`, {
          method: "POST",
          token: parent.token,
          body,
        });
        assert.equal(res.status, 400, JSON.stringify(body));
      }
      // Nor is a question read aloud
      assert.equal((await read(child, placement.id, code)).status, 400);
      assert.equal((await saved(placement.id)).items[0].answeredAt, null);
    });
  });

  describe("a word read aloud", () => {
    it("accepted: the AI gets the word and an id without the child", async () => {
      const { child, placement } = await atWord();
      assert.deepEqual([placement.item.seconds, placement.item.readAgain], [30, false]);
      const { status, json } = await read(child, placement.id, placement.item.code);
      assert.equal(status, 200);
      assert.equal(json.placement.next, "quran");

      const [call] = calls;
      assert.deepEqual(Object.keys(call).sort(), ["attemptId", "audio", "expectedWord", "kind"]);
      assert.equal(call.kind, "word");
      assert.equal(call.expectedWord, placement.item.word);
      assert.equal(call.attemptId, `${placement.id}-AR-R-1-1`);
      assert.ok(!call.attemptId.includes(child.id));
      assert.equal((await Child.findById(child.id)).arabicLevel, 4);
      assert.equal(await ArabicAttempt.countDocuments({ childId: child.id }), 0);
    });

    it("not accepted: a second word, and the level stays intermediate after both", async () => {
      const { child, placement } = await atWord();
      outcomes = [result("uncertain", [finding("ERR_MEM_SUBSTITUTION")]), FALLBACK];
      const one = await read(child, placement.id, "AR-R-1");
      assert.equal(one.json.placement.item.code, "AR-R-2");
      assert.equal(one.json.placement.item.readAgain, false);
      const two = await read(child, placement.id, "AR-R-2");
      assert.equal(two.json.placement.status, "completed");
      assert.equal((await Child.findById(child.id)).arabicLevel, 2);
      assert.doesNotMatch(JSON.stringify(await saved(placement.id)), /SECRET/);
    });

    it("unreadable twice: the spare word", async () => {
      const { child, placement } = await atWord();
      outcomes = [AGAIN, result("uncertain", [], { quality: "too_quiet" })];
      const one = (await read(child, placement.id, "AR-R-1")).json.placement.item;
      assert.deepEqual([one.code, one.readAgain], ["AR-R-1", true]);
      const two = (await read(child, placement.id, "AR-R-1")).json.placement.item;
      assert.deepEqual([two.code, two.readAgain], ["AR-R-3", false]);
    });
  });

  describe("an ayah read aloud", () => {
    it("accepted: checked at advanced, with the counts saved and nothing else", async () => {
      const { child, placement } = await atPassage();
      const { code, ayah } = placement.item;
      assert.equal((await read(child, placement.id, code)).status, 200);
      const { kind, attemptId, audio, ...sent } = calls[0];
      assert.equal(kind, "ayah");
      assert.ok(audio.buffer.length && !attemptId.includes(child.id));
      assert.deepEqual(sent, { surah: ayah.surah, ayah: ayah.ayah, level: "advanced" });

      const item = (await saved(placement.id)).items.find(({ itemCode }) => itemCode === code);
      assert.deepEqual(Object.keys(item).sort(), [
        "answeredAt",
        "correct",
        "decision",
        "haraka",
        "itemCode",
        "lastAttemptId",
        "qalqala",
        "reads",
        "wordErrors",
      ]);
      assert.deepEqual([item.decision, item.wordErrors, item.reads], ["accepted", 0, 1]);
    });

    it("word errors lower the level, and no attempt or teacher note is made", async () => {
      const { child, placement } = await atPassage();
      const words = [0, 1].map((index) => finding("ERR_MEM_OMISSION", index));
      // Every ayah of the bank has at most 5 words
      outcomes = Array.from({ length: 4 }, () => result("error", words));
      const res = await readAll(child, placement);
      assert.equal(res.json.placement.level, "beginner");
      const done = await saved(placement.id);
      assert.deepEqual([done.level, done.provisional], [0, false]);
      assert.doesNotMatch(JSON.stringify(done), /SECRET|ERR_MEM/);
      assert.equal(await QuranAttempt.countDocuments({ childId: child.id }), 0);
    });

    it("a sure haraka: intermediate; a qalqala: still advanced", async () => {
      for (const [code, level] of [
        ["ERR_PRON_HARAKA", 2],
        ["ERR_TAJ_QALQALA_OMIT", 4],
      ]) {
        const { child, placement } = await atPassage();
        outcomes = [result("error", [finding(code)])];
        await readAll(child, placement);
        assert.equal((await Child.findById(child.id)).quranLevel, level, code);
      }
    });

    it("uncertain: read once more, then left out of the count", async () => {
      const { child, placement } = await atPassage();
      const { code } = placement.item;
      const unsure = result("uncertain", [finding("ERR_MEM_OMISSION", 0, 0.5)]);
      outcomes = [unsure, unsure];
      const one = (await read(child, placement.id, code)).json.placement.item;
      assert.deepEqual([one.code, one.readAgain], [code, true]);
      const two = (await read(child, placement.id, code)).json.placement;
      assert.notEqual(two.item.code, code);
      assert.deepEqual(
        calls.map(({ attemptId }) => attemptId),
        [1, 2].map((n) => `${placement.id}-${code}-${n}`),
      );
      const res = await readAll(child, two);
      assert.equal(res.json.placement.level, "advanced");
      assert.equal((await saved(placement.id)).provisional, false);
    });

    it("nothing clear, or the AI down: a provisional level from the circles", async () => {
      for (const [right, outcome, level] of [
        [true, FALLBACK, 2],
        [false, AGAIN, 0],
      ]) {
        const { child, placement } = await atPassage({ right });
        outcomes = Array.from({ length: 8 }, () => outcome);
        const res = await readAll(child, placement);
        assert.doesNotMatch(JSON.stringify(res.json), /provisional/);
        const done = await saved(placement.id);
        assert.deepEqual([done.level, done.provisional, done.status], [level, true, "completed"]);
        assert.equal((await Child.findById(child.id)).quranLevel, level);
      }
    });

    it("a time-out needs no audio, never calls the AI, and counts as a reading", async () => {
      const { child, placement } = await atPassage();
      const { code } = placement.item;
      const options = { audio: null, timedOut: "true" };
      const one = await read(child, placement.id, code, options);
      assert.equal(one.status, 200);
      assert.equal(one.json.placement.item.readAgain, true);
      const two = await read(child, placement.id, code, options);
      assert.notEqual(two.json.placement.item.code, code);
      assert.equal(calls.length, 0);
    });

    it("the same upload twice counts once", async () => {
      const { child, placement } = await atPassage();
      outcomes = [AGAIN];
      const { code } = placement.item;
      const one = await read(child, placement.id, code, { clientAttemptId: "same" });
      const two = await read(child, placement.id, code, { clientAttemptId: "same" });
      assert.deepEqual(two.json.placement, one.json.placement);
      assert.equal(calls.length, 1);
    });

    it("needs an audio file, a clientAttemptId and an item of the test", async () => {
      const { child, placement } = await atPassage();
      for (const options of [
        { audio: null },
        { audio: "" },
        { type: "text/plain" },
        { clientAttemptId: "" },
        { timedOut: "yes" },
      ]) {
        const res = await read(child, placement.id, placement.item.code, options);
        assert.equal(res.status, 400, JSON.stringify(options));
      }
      assert.equal((await read(child, placement.id, "QP-NOPE-1")).status, 400);
      assert.equal(calls.length, 0);
    });
  });

  it("adds evidence to the Growth Map", async () => {
    const { child, placement } = await atPassage();
    await readAll(child, placement);
    const evidence = await EvidenceEvent.find({ childId: child.id, sourceType: "assessment" });
    assert.equal(evidence.length, 1);
  });

  it("is taken once per track", async () => {
    const child = await activeChild();
    const { res } = await take(child, "arabic");
    assert.equal((await start(child, "arabic")).status, 409);
    assert.equal((await answer(child, res.json.placement.id, "AR-L-1", "a")).status, 409);
  });

  it("the Quran part waits for the Arabic part", async () => {
    const res = await start(await activeChild(), "quran");
    assert.equal(res.status, 409);
    assert.match(res.json.message, /Arabic part comes first/);
  });

  it("a Quran level the teacher confirmed skips the Quran part", async () => {
    const child = await activeChild({ quranLevel: 3 });
    await Child.updateOne({ _id: child.id }, { $set: { quranLevelConfirmedAt: new Date() } });
    const { res } = await take(child, "arabic");
    assert.deepEqual([res.json.placement.next, res.json.placement.level], [null, "intermediate"]);
    assert.equal((await start(child, "quran")).status, 409);
    assert.equal((await Child.findById(child.id)).quranLevel, 3);
  });

  it("a level confirmed during the Quran part stops it", async () => {
    const { child, placement } = await atPassage();
    await Child.updateOne({ _id: child.id }, { $set: { quranLevelConfirmedAt: new Date() } });
    assert.equal((await read(child, placement.id, placement.item.code)).status, 409);
    assert.equal(calls.length, 0);
  });

  it("refuses an unknown track, and the removed `answer`", async () => {
    const child = await activeChild();
    for (const track of ["faith", "QURAN", "", undefined, { $ne: "" }]) {
      assert.equal((await start(child, track)).status, 400, String(track));
    }
    const res = await api(`/children/${child.id}/placement`, {
      method: "POST",
      token: parent.token,
      body: { track: "arabic", answer: { assessmentId: "a".repeat(24), code: "X", choice: "a" } },
    });
    assert.equal(res.status, 400);
  });

  it("needs a child with consent, for a reading too", async () => {
    assert.equal((await start(await createChild(parent.token), "arabic")).status, 403);

    const { child, placement } = await atPassage();
    await consent(child.id, "withdrawn");
    assert.equal((await read(child, placement.id, placement.item.code)).status, 403);
    assert.equal(calls.length, 0);
  });

  it("another family cannot start, answer, read or see it", async () => {
    const { child, placement } = await atPassage();
    const { code } = placement.item;
    const seen = api(`/children/${child.id}/placement`, { token: other.token });
    for (const res of await Promise.all([
      start(child, "quran", other.token),
      answer(child, placement.id, code, "a", other.token),
      readItem(child.id, placement.id, code, other.token),
      seen,
    ])) {
      assert.equal(res.status, 404);
    }
    // Nor through their own child
    const theirs = await createChild(other.token);
    const viaOwn = await readItem(theirs.id, placement.id, code, other.token);
    assert.ok([403, 404].includes(viaOwn.status));
    assert.equal(calls.length, 0);
  });

  it("answers 404 for a test id that is not one", async () => {
    const child = await activeChild();
    for (const id of ["nope", "000000000000000000000000"]) {
      assert.equal((await answer(child, id, "X", "a")).status, 404);
    }
  });

  it("answers 404 when an age band has no questions yet", async (t) => {
    const child = await activeChild({ dateOfBirth: `${year - 7}-01-01`, arabicLevel: 4 });
    // Take away the questions of this age band for this test only: a release the API would refuse
    // to publish, so written straight to the database, then the seed's items again
    // Imported here: it reads the settings, which must come after UPLOAD_RATE_LIMIT below
    const { forgetBank, seedPlacementBank } = await import("../../src/placement/placementBank.js");
    await seedPlacementBank();
    const latest = await PlacementBank.findOne().sort({ number: -1 }).lean();
    const versions = await PlacementItem.find({ _id: { $in: latest.items } }).lean();
    const without = await PlacementItem.insertMany(
      versions
        .filter(({ type }) => type === "question")
        // Copies, each a version of its own: a new id, and its own root
        .map((question) => ({
          ...question,
          _id: undefined,
          rootId: undefined,
          status: "archived",
          body: { ...question.body, ageBands: question.body.ageBands.filter((b) => b !== "6-8") },
        })),
    );
    const others = versions.filter(({ type }) => type !== "question").map(({ _id }) => _id);
    const release = (number, items) => PlacementBank.create({ number, items, reason: "publish" });
    await release(latest.number + 1, [...without.map(({ _id }) => _id), ...others]);
    forgetBank();
    t.after(async () => {
      await release(latest.number + 2, latest.items);
      forgetBank();
    });

    for (const track of ["arabic", "quran"]) {
      const res = await start(child, track);
      assert.equal(res.status, 404);
      assert.match(res.json.message, /No placement test/);
    }
  });

  describe("the item bank", () => {
    const accepts = (change) => {
      const file = structuredClone(PLACEMENT);
      change(file);
      return placementFileSchema.safeParse(file).success;
    };
    const item = (file, code) => file.items.find((one) => one.code === code);

    it("has what the rules draw, for every age band", () => {
      assert.ok(accepts(() => {}));
      for (const band of ["6-8", "9-11", "12-14"]) {
        const items = PLACEMENT.items.filter(({ ageBands }) => ageBands.includes(band));
        const count = (fields) =>
          items.filter((one) => Object.entries(fields).every(([key, value]) => one[key] === value))
            .length;
        // Two letters questions without the recordings too
        assert.ok(count({ step: "letters", kind: "choice" }) >= 2);
        assert.ok(count({ step: "words" }) >= 2);
        assert.ok(count({ step: "reading", difficulty: "hard" }) >= 2);
        assert.equal(count({ step: "reading", difficulty: "spare" }), 1);
        assert.ok(count({ step: "quran_circle", difficulty: "easy" }) >= 2);
        assert.ok(count({ step: "quran_circle", difficulty: "hard" }) >= 1);
      }
    });

    it("refuses a file the test cannot use", () => {
      const changes = {
        "an answer not in the choices": (f) => (item(f, "AR-L-1").answer = "z"),
        "a code twice": (f) => f.items.push(f.items[0]),
        "a letter that is not one": (f) => (item(f, "AR-L-2").letterAudio.code = "L-NOPE"),
        "two words to read": (f) => (item(f, "AR-R-1").expected = "قَمَر قَمَر"),
        "an unknown ayah": (f) => (item(f, "QC-E-1").ayah = { surah: 2, ayah: 1 }),
        "an ayah's text in the file": (f) => (item(f, "QC-E-1").text = "x"),
        "a right answer that is not a word of the ayah": (f) => (item(f, "QC-E-1").answer = "a"),
        "a right answer in another script": (f) => {
          const right = item(f, "QC-H-2").choices.find(({ id }) => id === "d");
          Object.assign(right, { ar: "النَّاسِ", en: "النَّاسِ" });
          item(f, "QC-H-2").answer = "d";
        },
        "a passage outside the prototype": (f) => (f.passages[0].surah = 85),
        "a gap in a passage": (f) => (f.passages[0].ayat = [1, 3]),
        "a circle ayah in a passage": (f) => (item(f, "QC-E-1").ayah = { surah: 112, ayah: 1 }),
      };
      for (const [name, change] of Object.entries(changes)) {
        assert.equal(accepts(change), false, name);
      }
    });
  });
});
