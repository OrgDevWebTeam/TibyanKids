// The Arabic planet's levels: every item in the content admin's order, a few a day, followed by the
// child's day, the level's progress and the teacher's level-up. Synthetic data only.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import ArabicPlan from "../../../src/features/arabic/models/ArabicPlan.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import { ARABIC } from "../../../src/features/arabic/services/arabicItems.js";
import { getArabicLevelUpEligibility } from "../../../src/features/arabic/services/arabicLevelUp.js";

const codes = (stage) => ARABIC[stage].map((item) => item.code);

describe("the order of the Arabic planet", () => {
  let contentAdmin;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    contentAdmin = await makeStaff("content_admin");
    parent = await registerParent();
  });
  after(stopTestApp);

  beforeEach(async () => {
    await ArabicPlan.deleteMany({});
    const made = await createChild(parent.token);
    const consent = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(consent.status, 201);
    child = await Child.findByIdAndUpdate(
      made.id,
      { $set: { arabicLevel: 0 } },
      { returnDocument: "after" },
    );
  });

  const save = (level, items, token = contentAdmin.token) =>
    api(`/content/arabic-levels/${level}/order`, { method: "PUT", token, body: { items } });
  const today = async () => {
    const res = await api(`/children/${child.id}/arabic/today`, { token: parent.token });
    assert.equal(res.status, 200);
    return res.json.items;
  };

  it("lists every level with all its items", async () => {
    const { status, json } = await api("/content/arabic-levels", { token: contentAdmin.token });
    assert.equal(status, 200);
    assert.deepEqual(
      json.levels.map(({ level, stage, items }) => [level, stage, items.map(({ code }) => code)]),
      [
        ["beginner", "letters", codes("letters")],
        ["intermediate", "words", codes("words")],
        ["advanced", "sentences", codes("sentences")],
      ],
    );
    const [letters, words, sentences] = json.levels.map((level) => level.items[0]);
    const [alif] = ARABIC.letters;
    assert.deepEqual(letters, { code: alif.code, text: alif.letter, meaning: alif.name });
    assert.equal(words.meaning.en, ARABIC.words[0].meaning.en);
    assert.equal(sentences.meaning.ar, null);
  });

  it("is for the content team only", async () => {
    assert.equal((await api("/content/arabic-levels", { token: parent.token })).status, 403);
    assert.equal((await api("/content/arabic-levels")).status, 401);
    const reviewer = await makeStaff("reviewer");
    assert.equal((await save("beginner", codes("letters"), reviewer.token)).status, 403);
    assert.equal((await save("beginner", codes("letters"), parent.token)).status, 403);
  });

  it("gives the child the first three letters of the new order", async () => {
    const order = codes("letters").reverse();
    const { status, json } = await save("beginner", order);
    assert.equal(status, 200);
    assert.deepEqual(
      json.level.items.map(({ code }) => code),
      order,
    );
    assert.deepEqual(
      (await today()).map(({ code }) => code),
      order.slice(0, 3),
    );
    assert.ok(
      await AuditEvent.exists({ action: "planet_order.saved", "meta.field": "arabic beginner" }),
    );
  });

  it("reads days planned before as an order: the letters left out come last", async () => {
    const letters = codes("letters");
    await ArabicPlan.create({
      level: "beginner",
      days: [[letters[9]], ["L-GONE", letters[4]]],
      updatedBy: new mongoose.Types.ObjectId(),
    });
    assert.deepEqual(
      (await today()).map(({ code }) => code),
      [letters[9], letters[4], letters[0]],
    );
    const progress = await api(`/children/${child.id}/arabic/progress`, { token: parent.token });
    assert.equal(progress.json.progress.letters.items, letters.length);
    const eligibility = await getArabicLevelUpEligibility(await Child.findById(child.id));
    assert.equal(eligibility.required, letters.length);
  });

  it("refuses a list that is not every item once, and an unknown level", async () => {
    const letters = codes("letters");
    assert.equal((await save("beginner", letters.slice(1))).status, 409);
    assert.equal((await save("beginner", [...letters.slice(1), codes("words")[0]])).status, 409);
    assert.equal((await save("beginner", [...letters.slice(1), letters[1]])).status, 400);
    assert.equal((await save("beginner", [...letters.slice(1), "not a code"])).status, 400);
    assert.equal((await save("expert", letters)).status, 404);
    assert.equal(await ArabicPlan.countDocuments(), 0);
  });
});
