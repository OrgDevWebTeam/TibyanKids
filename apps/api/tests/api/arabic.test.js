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
} from "../helpers/api.js";
import ArabicAttempt from "../../src/Models/ArabicAttempt.js";
import { ARABIC } from "../../src/arabic/arabicItems.js";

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
    ({ default: app } = await import("../../src/app.js"));
    await ArabicAttempt.init();
    // A fake AI service that remembers what it was sent
    app.locals.aiClient = {
      async checkWord(request) {
        calls.push(request);
        const outcome = structuredClone(nextOutcome);
        if (outcome.result) outcome.result.attemptId = request.attemptId;
        return outcome;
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
    { clientAttemptId = randomUUID(), owner = parent, c = child } = {},
  ) {
    const form = new FormData();
    form.set("clientAttemptId", clientAttemptId);
    form.set("audio", new Blob([Buffer.from("audio")], { type: "audio/webm" }), "w.webm");
    const res = await fetch(apiUrl(`${base(c)}/words/${code}/attempts`), {
      method: "POST",
      headers: { authorization: `Bearer ${owner.token}` },
      body: form,
    });
    return { status: res.status, json: await res.json() };
  }
  const progress = () => api(`${base()}/progress`, { token: parent.token });

  it("lists each stage's items, without the answers to the meaning questions", async () => {
    for (const stage of ["letters", "words", "meanings"]) {
      const res = await api(`${base()}/items?stage=${stage}`, { token: parent.token });
      assert.equal(res.status, 200);
      assert.equal(res.json.items.length, ARABIC[stage].length);
      assert.equal(res.json.sample, true);
    }
    const meanings = await api(`${base()}/items?stage=meanings`, { token: parent.token });
    assert.ok(meanings.json.items.every((q) => !("answer" in q) && q.word));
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

  it("unclear audio is not an attempt", async () => {
    nextOutcome = { kind: "result", result: result("uncertain", { quality: "too_noisy" }) };
    const noisy = await readWord("W-BAYT");
    assert.equal(noisy.json.status, "record_again");
    assert.equal(noisy.json.messageKey, "FEEDBACK_ARABIC_WORD_AUDIO_UNCLEAR");
    nextOutcome = { kind: "record_again", code: "DECODE_FAILED" };
    assert.equal((await readWord("W-BAYT")).json.status, "record_again");
    assert.equal(await ArabicAttempt.countDocuments(), 0);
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
      letters: { items: 3, done: 1, tries: 2 },
      words: { items: 3, done: 1, tries: 2 },
      meanings: { items: 2, done: 1, tries: 2 },
    });
  });

  it("needs consent, and another family gets nothing", async () => {
    assert.equal((await letter("L-BA", randomUUID(), other)).status, 404);
    assert.equal((await readWord("W-BAYT", { owner: other })).status, 404);
    const waiting = await createChild(parent.token);
    assert.equal((await readWord("W-BAYT", { c: waiting })).status, 403);
    assert.equal(calls.length, 0);
  });
});
