// The content admin's Arabic plan of each level: saved and cleared by staff only, and followed by
// the child's day, the level's progress and the teacher's level-up. Synthetic data only.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../helpers/api.js";
import ArabicPlan from "../../src/Models/ArabicPlan.js";
import AuditEvent from "../../src/Models/AuditEvent.js";
import Child from "../../src/Models/Child.js";
import { ARABIC } from "../../src/arabic/arabicItems.js";
import { getArabicLevelUpEligibility } from "../../src/arabic/arabicLevelUp.js";

const codes = (stage) => ARABIC[stage].map((item) => item.code);

describe("Arabic plans", () => {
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

  // The plan's days; a plain list of items is one day
  const save = (level, days, token = contentAdmin.token) =>
    api(`/content/arabic-plans/${level}`, {
      method: "PUT",
      token,
      body: { days: Array.isArray(days[0]) ? days : [days] },
    });

  it("lists every level with no plan, and the items each can choose from", async () => {
    const { status, json } = await api("/content/arabic-plans", { token: contentAdmin.token });
    assert.equal(status, 200);
    assert.deepEqual(
      json.plans.map(({ level, stage, days }) => ({ level, stage, days })),
      [
        { level: "beginner", stage: "letters", days: null },
        { level: "intermediate", stage: "words", days: null },
        { level: "advanced", stage: "sentences", days: null },
      ],
    );
    const [letters, words, sentences] = json.plans.map((plan) => plan.options);
    assert.equal(letters.length, ARABIC.letters.length);
    assert.deepEqual(letters[0], {
      code: ARABIC.letters[0].code,
      text: ARABIC.letters[0].letter,
      meaning: ARABIC.letters[0].name,
    });
    assert.equal(words[0].meaning.en, ARABIC.words[0].meaning.en);
    assert.equal(sentences[0].meaning.ar, null);
  });

  it("is for the content team only", async () => {
    assert.equal((await api("/content/arabic-plans", { token: parent.token })).status, 403);
    assert.equal((await api("/content/arabic-plans")).status, 401);
    const reviewer = await makeStaff("reviewer");
    const items = codes("letters").slice(0, 3);
    assert.equal((await save("beginner", items, reviewer.token)).status, 403);
    assert.equal((await save("beginner", items, parent.token)).status, 403);
  });

  it("saves the days in their order, and the child's day is the plan's first day", async () => {
    const letters = codes("letters");
    const days = [[letters[9], letters[4]], letters.slice(5, 9)];
    const { status, json } = await save("beginner", days);
    assert.equal(status, 200);
    assert.deepEqual(json.plan.days, days);
    assert.equal(json.plan.stage, "letters");

    const today = await api(`/children/${child.id}/arabic/today`, { token: parent.token });
    assert.equal(today.status, 200);
    assert.deepEqual(
      today.json.items.map((item) => item.code),
      days[0],
    );
    // Three choices of the plan's letters, the next day's letter making up a short day
    const choices = today.json.items[0].questions[0].choices.map((choice) => choice.id);
    assert.deepEqual(choices, [letters[9], letters[4], letters[5]]);

    const audit = await AuditEvent.findOne({ action: "arabic_plan.saved" }).lean();
    assert.equal(audit.meta.field, "beginner");
  });

  it("counts only the plan's items for the progress and the teacher's level-up", async () => {
    const items = codes("letters").slice(0, 3);
    await save("beginner", items);
    const progress = await api(`/children/${child.id}/arabic/progress`, { token: parent.token });
    assert.equal(progress.status, 200);
    assert.equal(progress.json.progress.letters.items, 3);
    const eligibility = await getArabicLevelUpEligibility(await Child.findById(child.id));
    assert.equal(eligibility.required, 3);
  });

  it("refuses another level's items, an item twice, too few and an unknown level", async () => {
    const letters = codes("letters");
    assert.equal((await save("beginner", [[letters[0], letters[1]], [letters[0]]])).status, 400);
    assert.equal((await save("beginner", [letters.slice(0, 3), []])).status, 400);
    const wrong = await save("beginner", [...letters.slice(0, 2), codes("words")[0]]);
    assert.equal(wrong.status, 400);
    assert.equal((await save("beginner", [letters[0], letters[1], letters[0]])).status, 400);
    assert.equal((await save("beginner", letters.slice(0, 2))).status, 400);
    assert.equal((await save("expert", letters.slice(0, 3))).status, 404);
    assert.equal((await save("beginner", ["not a code", ...letters.slice(0, 2)])).status, 400);
    assert.equal(await ArabicPlan.countDocuments(), 0);
  });

  it("clears a plan: the level learns every item again", async () => {
    await save("intermediate", codes("words").slice(0, 5));
    const { status, json } = await api("/content/arabic-plans/intermediate", {
      method: "DELETE",
      token: contentAdmin.token,
    });
    assert.equal(status, 200);
    assert.equal(json.plan.days, null);
    assert.equal(await ArabicPlan.countDocuments(), 0);
    assert.ok(await AuditEvent.exists({ action: "arabic_plan.cleared" }));
  });
});
