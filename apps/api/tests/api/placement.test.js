import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../helpers/api.js";
import Child from "../../src/Models/Child.js";
import Competency from "../../src/Models/Competency.js";
import EvidenceEvent from "../../src/Models/EvidenceEvent.js";
import {
  PLACEMENT,
  itemsFor,
  levelForScore,
  placementFileSchema,
} from "../../src/placement/placementItems.js";

const year = new Date().getFullYear();

describe("the placement test (BE-05)", () => {
  let parent;
  let other;

  before(async () => {
    await startTestApp();
    parent = await registerParent();
    other = await registerParent();
    await Competency.create({ domain: "quran", code: "Q-1", name: { ar: "أ", en: "One" } });
  });
  after(stopTestApp);

  // A child with consent, 9 years old by default
  async function activeChild(overrides = {}) {
    const child = await createChild(parent.token, overrides);
    const res = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(res.status, 201);
    return child;
  }

  const start = (childId, track, token = parent.token) =>
    api(`/children/${childId}/placement`, { method: "POST", token, body: { track } });
  const answer = (childId, id, answers, token = parent.token) =>
    api(`/children/${childId}/placement/${id}/answers`, {
      method: "POST",
      token,
      body: { answers },
    });
  const rightAnswers = (questions) =>
    questions.map((q) => ({
      code: q.code,
      choice: PLACEMENT.items.find((i) => i.code === q.code).answer,
    }));
  const wrongAnswers = (questions) =>
    questions.map((q) => {
      const item = PLACEMENT.items.find((i) => i.code === q.code);
      return { code: q.code, choice: item.choices.find((c) => c.id !== item.answer).id };
    });

  it("gives the questions of the track and age band, without the answers", async () => {
    const child = await activeChild();
    const res = await start(child.id, "quran");
    assert.equal(res.status, 201);

    const { placement } = res.json;
    assert.equal(placement.track, "quran");
    assert.equal(placement.status, "in_progress");
    assert.deepEqual(
      placement.questions.map((q) => q.code),
      itemsFor("quran", "9-11").map((i) => i.code),
    );
    for (const question of placement.questions) {
      assert.deepEqual(Object.keys(question).sort(), ["choices", "code", "prompt"]);
      assert.ok(question.prompt.ar && question.prompt.en);
    }
    assert.equal(JSON.stringify(res.json).includes('"answer"'), false);
  });

  it("marks the answers, gives a level and saves it on the child", async () => {
    const child = await activeChild();
    const { placement } = (await start(child.id, "quran")).json;

    const res = await answer(child.id, placement.id, rightAnswers(placement.questions));
    assert.equal(res.status, 200);
    assert.equal(res.json.placement.status, "completed");
    assert.equal(res.json.placement.score, 100);
    assert.equal(res.json.placement.level, 5);
    assert.equal(res.json.placement.right, placement.questions.length);

    assert.equal((await Child.findById(child.id)).quranLevel, 5);

    const status = await api(`/children/${child.id}/placement`, { token: parent.token });
    assert.deepEqual(
      status.json.tracks.map((t) => [t.track, t.status, t.level]),
      [
        ["quran", "completed", 5],
        ["arabic", "not_started", undefined],
      ],
    );
  });

  it("wrong answers give a low level, in the track that was tested", async () => {
    const child = await activeChild({ quranLevel: 3 });
    const { placement } = (await start(child.id, "arabic")).json;

    const res = await answer(child.id, placement.id, wrongAnswers(placement.questions));
    assert.equal(res.json.placement.score, 0);
    assert.equal(res.json.placement.level, 0);

    const saved = await Child.findById(child.id);
    assert.equal(saved.arabicLevel, 0);
    assert.equal(saved.quranLevel, 3);
  });

  it("adds evidence to the Growth Map", async () => {
    const child = await activeChild();
    const { placement } = (await start(child.id, "quran")).json;
    await answer(child.id, placement.id, rightAnswers(placement.questions));

    const evidence = await EvidenceEvent.find({ childId: child.id, sourceType: "assessment" });
    assert.equal(evidence.length, 1);
  });

  it("gives back the open test instead of starting a second one", async () => {
    const child = await activeChild();
    const first = await start(child.id, "quran");
    const again = await start(child.id, "quran");

    assert.equal(again.status, 200);
    assert.equal(again.json.placement.id, first.json.placement.id);
  });

  it("is taken once per track", async () => {
    const child = await activeChild();
    const { placement } = (await start(child.id, "quran")).json;
    await answer(child.id, placement.id, rightAnswers(placement.questions));

    assert.equal((await start(child.id, "quran")).status, 409);
    const twice = await answer(child.id, placement.id, rightAnswers(placement.questions));
    assert.equal(twice.status, 409);
  });

  it("answers sent at the same moment finish it only once", async () => {
    const child = await activeChild();
    const { placement } = (await start(child.id, "quran")).json;

    const answers = await Promise.all(
      Array.from({ length: 5 }, () =>
        answer(child.id, placement.id, rightAnswers(placement.questions)),
      ),
    );
    assert.equal(answers.filter((res) => res.status === 200).length, 1);
    assert.equal(answers.filter((res) => res.status === 409).length, 4);
  });

  it("needs every question answered exactly once, and nothing else", async () => {
    const child = await activeChild();
    const { placement } = (await start(child.id, "quran")).json;
    const all = rightAnswers(placement.questions);

    for (const answers of [
      all.slice(1),
      [...all, all[0]],
      [...all.slice(1), { code: "SAMPLE-ARABIC-1", choice: "b" }],
      [],
      [{ ...all[0], extra: 1 }, ...all.slice(1)],
      [{ code: { $ne: "" }, choice: "a" }],
    ]) {
      const res = await answer(child.id, placement.id, answers);
      assert.equal(res.status, 400, JSON.stringify(answers));
    }
    // Still open after all that
    assert.equal((await answer(child.id, placement.id, all)).status, 200);
  });

  it("refuses an unknown track", async () => {
    const child = await activeChild();
    for (const track of ["faith", "QURAN", "", undefined, { $ne: "" }]) {
      assert.equal((await start(child.id, track)).status, 400, String(track));
    }
  });

  it("needs a child with consent", async () => {
    const child = await createChild(parent.token);
    assert.equal((await start(child.id, "quran")).status, 403);
  });

  it("another family cannot start, answer or see it", async () => {
    const child = await activeChild();
    const { placement } = (await start(child.id, "quran")).json;

    assert.equal((await start(child.id, "quran", other.token)).status, 404);
    const res = await answer(
      child.id,
      placement.id,
      rightAnswers(placement.questions),
      other.token,
    );
    assert.equal(res.status, 404);
    assert.equal(
      (await api(`/children/${child.id}/placement`, { token: other.token })).status,
      404,
    );

    // Nor through their own child
    const theirs = await createChild(other.token);
    const viaOwn = await answer(
      theirs.id,
      placement.id,
      rightAnswers(placement.questions),
      other.token,
    );
    assert.ok([403, 404].includes(viaOwn.status));
  });

  it("answers 404 for a test id that is not one", async () => {
    const child = await activeChild();
    for (const id of ["nope", "000000000000000000000000"]) {
      assert.equal((await answer(child.id, id, [{ code: "X", choice: "a" }])).status, 404);
    }
  });

  it("answers 404 when an age band has no questions yet", async (t) => {
    const child = await activeChild({ dateOfBirth: `${year - 7}-01-01` });
    // Take away the questions of this age band for this test only
    const saved = PLACEMENT.items.map((item) => item.ageBands);
    t.after(() => PLACEMENT.items.forEach((item, i) => (item.ageBands = saved[i])));
    for (const item of PLACEMENT.items) item.ageBands = item.ageBands.filter((b) => b !== "6-8");

    const res = await start(child.id, "quran");
    assert.equal(res.status, 404);
    assert.match(res.json.message, /No placement test/);
  });

  describe("the rules", () => {
    it("turn a score into a level", () => {
      const cases = [
        [0, 0],
        [19, 0],
        [20, 1],
        [39, 1],
        [40, 2],
        [59, 2],
        [60, 3],
        [79, 3],
        [80, 4],
        [89, 4],
        [90, 5],
        [100, 5],
      ];
      for (const [score, level] of cases) assert.equal(levelForScore(score), level, String(score));
    });

    it("the question file has the right format and says it is a sample", () => {
      const file = JSON.parse(
        readFileSync(
          new URL("../../../../packages/contracts/data/placement_items.json", import.meta.url),
          "utf8",
        ),
      );
      assert.ok(placementFileSchema.safeParse(file).success);
      assert.equal(file.sample, true);
    });

    it("refuse a question whose answer is not one of its choices", () => {
      const broken = structuredClone(PLACEMENT);
      broken.items[0].answer = "z";
      assert.equal(placementFileSchema.safeParse(broken).success, false);

      const twice = structuredClone(PLACEMENT);
      twice.items.push(twice.items[0]);
      assert.equal(placementFileSchema.safeParse(twice).success, false);
    });
  });
});
