// The placement test, led by the API (docs/ai/placement-test-design.md). Its rules are in
// tests/features/placement/placementFlow.test.js.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";
import {
  answerItem,
  readItem,
  rightChoice,
  startTrack,
  takeTrack,
  wrongChoice,
} from "../../helpers/placement.js";
import ArabicAttempt from "../../../src/features/arabic/models/ArabicAttempt.js";
import Assessment from "../../../src/features/placement/models/Assessment.js";
import Child from "../../../src/features/children/models/Child.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import EvidenceEvent from "../../../src/features/progress/models/EvidenceEvent.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import PlacementBank from "../../../src/features/placement/models/PlacementBank.js";
import PlacementItem from "../../../src/features/placement/models/PlacementItem.js";
import { PLACEMENT } from "../../../src/features/placement/services/placementItems.js";
import { placementFileSchema } from "../../../src/features/placement/services/placementFile.js";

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
// A recording the AI service's quality gate turned down
const quality = (reason) => result("uncertain", [], { quality: reason });
const FALLBACK = { ...result("uncertain"), kind: "fallback", failure: "timeout" };

describe("the placement test (BE-05)", () => {
  let parent;
  let other;
  let calls;
  let outcomes; // what the fake AI says next, then ACCEPTED
  let holds; // the n-th call to the fake AI waits for holds[n]: requests at the same moment

  before(async () => {
    await startTestApp();
    const { default: app } = await import("../../../src/app.js");
    const reply = (kind) => async (request) => {
      calls.push({ kind, ...request });
      // Chosen on arrival, so a call held back still gets its own outcome
      const outcome = structuredClone(outcomes.shift() ?? ACCEPTED);
      const wait = holds[calls.length - 1];
      if (wait) await wait;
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
    holds = [];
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
      assert.equal(seconds, choices ? undefined : 55);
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

  const openItem = async (id) => (await saved(id)).items.find(({ answeredAt }) => !answeredAt);

  /**
   * Two readings of the open item sent at the same moment: both reach the AI before either is
   * saved. The AI answers them in `order` (by arrival), each saved before the next is answered.
   */
  async function atTheSameMoment(child, placement, order = [0, 1]) {
    const gates = [0, 1].map(() => {
      let open;
      const promise = new Promise((resolve) => {
        open = resolve;
      });
      return { promise, open };
    });
    holds = gates.map(({ promise }) => promise);
    const sent = [0, 1].map(() => read(child, placement.id, placement.item.code));
    while (calls.length < 2) await new Promise((resolve) => setTimeout(resolve, 5));
    for (const index of order) {
      const before = JSON.stringify(await openItem(placement.id));
      gates[index].open();
      for (let tries = 0; tries < 200; tries += 1) {
        if (JSON.stringify(await openItem(placement.id)) !== before) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }
    return Promise.all(sent);
  }

  describe("a word read aloud", () => {
    it("accepted: the AI gets the word and an id without the child", async () => {
      const { child, placement } = await atWord();
      const { seconds, readAgain, unclear, offerWithoutMicrophone } = placement.item;
      assert.deepEqual(
        [seconds, readAgain, unclear, offerWithoutMicrophone],
        [30, false, null, false],
      );
      const { status, json } = await read(child, placement.id, placement.item.code);
      assert.equal(status, 200);
      assert.equal(json.placement.next, "quran");

      const [call] = calls;
      assert.deepEqual(Object.keys(call).sort(), ["attemptId", "audio", "expectedWord", "kind"]);
      assert.equal(call.kind, "word");
      assert.equal(call.expectedWord, placement.item.word);
      // The assessment, the item, the reading, the unclear recordings and the AI failures before it
      assert.equal(call.attemptId, `${placement.id}-AR-R-1-1-0-0`);
      assert.ok(!call.attemptId.includes(child.id));
      assert.equal((await Child.findById(child.id)).arabicLevel, 4);
      assert.equal(await ArabicAttempt.countDocuments({ childId: child.id }), 0);
    });

    it("not accepted: a second word; the AI down twice on it: intermediate", async () => {
      const { child, placement } = await atWord();
      outcomes = [result("uncertain", [finding("ERR_MEM_SUBSTITUTION")]), FALLBACK, FALLBACK];
      const one = await read(child, placement.id, "AR-R-1");
      assert.equal(one.json.placement.item.code, "AR-R-2");
      assert.equal(one.json.placement.item.readAgain, false);
      const two = (await read(child, placement.id, "AR-R-2")).json.placement;
      assert.deepEqual([two.item.code, two.item.unclear.reason], ["AR-R-2", "ai_unavailable"]);
      const three = await read(child, placement.id, "AR-R-2");
      assert.equal(three.json.placement.status, "completed");
      assert.equal((await Child.findById(child.id)).arabicLevel, 2);
      assert.doesNotMatch(JSON.stringify(await saved(placement.id)), /SECRET/);
    });

    it("audio that is not a reading keeps the word open, and says why", async () => {
      const { child, placement } = await atWord();
      outcomes = [AGAIN, { kind: "record_again", code: "DECODE_FAILED" }, quality("too_short")];
      for (const [reason, count] of [
        ["empty", 1],
        ["unreadable", 2],
        ["too_short", 3],
      ]) {
        const { item } = (await read(child, placement.id, "AR-R-1")).json.placement;
        assert.deepEqual(
          [item.code, item.readAgain, item.unclear, item.offerWithoutMicrophone],
          ["AR-R-1", false, { reason, count }, count >= 3],
        );
      }
      assert.deepEqual(
        calls.map(({ attemptId }) => attemptId),
        [0, 1, 2].map((n) => `${placement.id}-AR-R-1-1-${n}-0`),
      );
      const open = await openItem(placement.id);
      assert.deepEqual([open.reads, open.unclear, open.decision], [0, 3, undefined]);
    });

    it("without the microphone: not heard, so the spare word follows", async () => {
      const { child, placement } = await atWord();
      const res = await read(child, placement.id, "AR-R-1", {
        audio: null,
        withoutMicrophone: "true",
      });
      assert.equal(res.json.placement.item.code, "AR-R-3");
      const done = (await saved(placement.id)).items.find(({ itemCode }) => itemCode === "AR-R-1");
      assert.deepEqual([done.decision, done.lastReason], ["unreadable", "no_microphone"]);
      assert.equal(calls.length, 0);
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
        "lastReason",
        "qalqala",
        "reads",
        "wordErrors",
      ]);
      assert.deepEqual(
        [item.decision, item.wordErrors, item.reads, item.lastReason],
        ["accepted", 0, 1, null],
      );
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

    it("heard but uncertain: read once more, then left out of the count", async () => {
      const { child, placement } = await atPassage();
      const { code } = placement.item;
      const unsure = result("uncertain", [finding("ERR_MEM_OMISSION", 0, 0.5)]);
      outcomes = [unsure, unsure];
      const one = (await read(child, placement.id, code)).json.placement.item;
      assert.deepEqual([one.code, one.readAgain, one.unclear], [code, true, null]);
      const two = (await read(child, placement.id, code)).json.placement;
      assert.notEqual(two.item.code, code);
      assert.deepEqual(
        calls.map(({ attemptId }) => attemptId),
        [1, 2].map((n) => `${placement.id}-${code}-${n}-0-0`),
      );
      const res = await readAll(child, two);
      assert.equal(res.json.placement.level, "advanced");
      assert.equal((await saved(placement.id)).provisional, false);
    });

    it("silence, noise, too short, too long or nothing: not counted, the ayah stays open", async () => {
      const { child, placement } = await atPassage();
      const { code } = placement.item;
      outcomes = ["silent", "too_noisy", "too_short", "too_long"].map(quality);
      const reasons = [];
      for (const options of [{}, {}, {}, {}, { audio: "" }]) {
        const { item, notice } = (await read(child, placement.id, code, options)).json.placement;
        assert.deepEqual([item.code, item.readAgain, notice], [code, false, undefined]);
        reasons.push(item.unclear.reason);
      }
      assert.deepEqual(reasons, ["silent", "too_noisy", "too_short", "too_long", "empty"]);
      // An empty upload never reaches the AI service
      assert.equal(calls.length, 4);
      const open = await openItem(placement.id);
      assert.deepEqual([open.reads, open.unclear, open.lastReason], [0, 5, "empty"]);
      assert.doesNotMatch(JSON.stringify(open), /audio|transcript/i);
    });

    it("after three unclear recordings the child may go on without the microphone", async () => {
      const { child, placement } = await atPassage();
      const { code } = placement.item;
      // The AI service failing is not the child's: it does not count towards the three
      outcomes = [quality("silent"), FALLBACK, quality("too_noisy"), quality("silent")];
      const offers = [];
      for (let i = 0; i < 4; i += 1) {
        const { item } = (await read(child, placement.id, code)).json.placement;
        offers.push([item.unclear.count, item.offerWithoutMicrophone]);
      }
      assert.deepEqual(offers, [
        [1, false],
        [1, false],
        [2, false],
        [3, true],
      ]);
    });

    it("a time-out with nothing recorded is not counted; the sixth closes the ayah", async () => {
      const { child, placement } = await atPassage();
      const { code } = placement.item;
      const options = { audio: null, timedOut: "true" };
      for (let i = 1; i < 6; i += 1) {
        const { item } = (await read(child, placement.id, code, options)).json.placement;
        assert.deepEqual(
          [item.code, item.readAgain, item.unclear.reason],
          [code, false, "timed_out"],
        );
      }
      const sixth = (await read(child, placement.id, code, options)).json.placement;
      assert.notEqual(sixth.item.code, code);
      const done = (await saved(placement.id)).items.find(({ itemCode }) => itemCode === code);
      assert.deepEqual([done.decision, done.reads, done.timeouts], ["unreadable", 0, 6]);
      assert.equal(calls.length, 0);
    });

    it("a time-out with what was recorded is checked as a reading", async () => {
      const { child, placement } = await atPassage();
      const { code } = placement.item;
      const res = await read(child, placement.id, code, { timedOut: "true" });
      assert.notEqual(res.json.placement.item.code, code);
      assert.equal(calls.length, 1);
    });

    it("the AI down once: tried again, not the child's fault; twice: the next ayah", async () => {
      const { child, placement } = await atPassage();
      const { code } = placement.item;
      outcomes = [FALLBACK, FALLBACK];
      const one = (await read(child, placement.id, code)).json.placement;
      assert.deepEqual(
        [one.item.code, one.item.unclear, one.notice],
        [code, { reason: "ai_unavailable", count: 0 }, undefined],
      );
      const two = (await read(child, placement.id, code)).json.placement;
      assert.notEqual(two.item.code, code);
      assert.equal(two.notice, "not_checked");
      assert.equal(two.item.unclear, null);
      assert.deepEqual(
        calls.map(({ attemptId }) => attemptId),
        [0, 1].map((n) => `${placement.id}-${code}-1-0-${n}`),
      );
      const done = (await saved(placement.id)).items.find(({ itemCode }) => itemCode === code);
      assert.deepEqual([done.decision, done.aiFailures, done.reads], ["uncertain", 2, 0]);
    });

    it("the AI down for the whole passage, or no microphone: a provisional level", async () => {
      for (const [right, options, level] of [
        [true, {}, 2],
        [false, { audio: null, withoutMicrophone: "true" }, 0],
      ]) {
        const { child, placement } = await atPassage({ right });
        outcomes = Array.from({ length: 8 }, () => FALLBACK);
        let res = { json: { placement } };
        while (res.json.placement.item) {
          res = await read(child, placement.id, res.json.placement.item.code, options);
          assert.equal(res.status, 200, JSON.stringify(res.json));
        }
        assert.doesNotMatch(JSON.stringify(res.json), /provisional/);
        const done = await saved(placement.id);
        assert.deepEqual([done.level, done.provisional, done.status], [level, true, "completed"]);
        assert.equal((await Child.findById(child.id)).quranLevel, level);
      }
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

    it("two unclear recordings at the same moment count once", async () => {
      const { child, placement } = await atPassage();
      outcomes = [quality("silent"), quality("silent")];
      const [one, two] = await atTheSameMoment(child, placement);
      assert.deepEqual([one.status, two.status], [200, 200]);
      assert.deepEqual(one.json.placement, two.json.placement);
      const open = await openItem(placement.id);
      assert.deepEqual([open.unclear, open.reads], [1, 0]);
    });

    it("a heard reading crossing an unclear one cannot undo it: one of the two counts", async () => {
      const { child, placement } = await atPassage();
      // The first to arrive is heard but uncertain; the second, silent, is answered and saved first
      outcomes = [result("uncertain", [finding("ERR_MEM_OMISSION", 0, 0.5)]), quality("silent")];
      const [late, early] = await atTheSameMoment(child, placement, [1, 0]);
      const open = await openItem(placement.id);
      assert.deepEqual([open.unclear, open.reads], [1, 0]);
      for (const res of [late, early]) {
        assert.deepEqual(res.json.placement.item.unclear, { reason: "silent", count: 1 });
      }
    });

    it("two AI failures at the same moment count once, and the ayah stays open", async () => {
      const { child, placement } = await atPassage();
      outcomes = [FALLBACK, FALLBACK];
      await atTheSameMoment(child, placement);
      const open = await openItem(placement.id);
      assert.deepEqual([open.itemCode, open.aiFailures], [placement.item.code, 1]);
    });

    it("a test opened before these rules goes on", async () => {
      const { child, placement } = await atPassage();
      const { code } = placement.item;
      // As an older API saved it: a time-out counted as an unreadable reading, and no new fields
      const at = (await saved(placement.id)).items.findIndex(({ itemCode }) => itemCode === code);
      await Assessment.updateOne(
        { _id: placement.id },
        { $set: { [`items.${at}.reads`]: 1, [`items.${at}.decision`]: "unreadable" } },
      );
      assert.equal((await start(child, "quran")).json.placement.item.readAgain, true);
      outcomes = [quality("silent"), ACCEPTED];
      const unclear = (await read(child, placement.id, code)).json.placement.item;
      assert.deepEqual([unclear.code, unclear.readAgain, unclear.unclear.count], [code, true, 1]);
      const heard = (await read(child, placement.id, code)).json.placement;
      assert.notEqual(heard.item.code, code);
      const done = (await saved(placement.id)).items[at];
      assert.deepEqual([done.reads, done.decision], [2, "accepted"]);
    });

    it("needs audio or a reason for none, a clientAttemptId and an item of the test", async () => {
      const { child, placement } = await atPassage();
      for (const options of [
        { audio: null },
        { type: "text/plain" },
        { clientAttemptId: "" },
        { timedOut: "yes" },
        { audio: null, withoutMicrophone: "yes" },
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
    const { forgetBank, seedPlacementBank } =
      await import("../../../src/features/placement/services/placementBank.js");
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
