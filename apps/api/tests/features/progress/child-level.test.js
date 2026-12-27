// The child's level on every planet: beginner, intermediate, advanced (src/features/progress/services/childLevel.js)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";
import Child from "../../../src/features/children/models/Child.js";
import Content from "../../../src/features/content/models/Content.js";
import FaithAttempt from "../../../src/features/content/models/FaithAttempt.js";
import Progress from "../../../src/features/progress/models/Progress.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import QuranPlan from "../../../src/features/quran/models/QuranPlan.js";
import ArabicAttempt from "../../../src/features/arabic/models/ArabicAttempt.js";
import { ARABIC } from "../../../src/features/arabic/services/arabicItems.js";
import RewardEvent from "../../../src/features/progress/models/RewardEvent.js";
import { setStartingLevel } from "../../../src/features/progress/services/childLevel.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import { migrateContentLevels } from "../../../scripts/migrate-content-levels.js";

const oid = () => new mongoose.Types.ObjectId();
const label = { ar: "ar", en: "en" };
const question = (code) => ({
  code,
  prompt: label,
  choices: ["a", "b"].map((choice) => ({ code: choice, label: label })),
  answer: "a",
});

describe("the child's level (Osama, 17/12)", () => {
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    await Promise.all([Progress.init(), RewardEvent.init(), FaithAttempt.init()]);
  });
  after(stopTestApp);

  beforeEach(async () => {
    await Promise.all([Content.deleteMany({}), QuranPlan.deleteMany({})]);
    parent = await registerParent();
    const made = await createChild(parent.token);
    const consent = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(consent.status, 201);
    // The placement tests: Quran 3 and Arabic 2, both intermediate
    await Child.updateOne({ _id: made.id }, { $set: { quranLevel: 3, arabicLevel: 2 } });
    child = await Child.findById(made.id);
  });

  const call = (path, method = "GET", body) =>
    api(`/children/${child.id}${path}`, { method, token: parent.token, body });
  const insert = async (level, fields) => {
    const _id = oid();
    await Content.collection.insertOne({
      _id,
      rootId: _id,
      version: 1,
      title: "Item",
      ageBand: child.ageBand,
      status: "published",
      estimatedMinutes: 5,
      competencies: [],
      level,
      ...fields,
    });
    return _id;
  };
  const lesson = (level, questions = ["one"]) =>
    insert(level, {
      type: "lesson",
      domain: "character",
      material: { format: "character", title: label, questions: questions.map(question) },
    });
  const story = (level) =>
    insert(level, { type: "story", domain: "future_skills", material: { format: "video" } });
  const finish = (contentId) =>
    Progress.create({
      childId: child._id,
      familyId: child.familyId,
      contentId,
      status: "completed",
      completedAt: new Date(),
    });

  // The content admin's Quran plan of the level: two ayat, 10 XP each
  const plan = (level) =>
    QuranPlan.create({ level, days: [{ surah: 1, fromAyah: 1, toAyah: 2 }], updatedBy: oid() });
  const words = () => ARABIC.words.length * 5;
  // Every task of the Quran plan and the Arabic stage done at the level, as Qusai's rules read them
  const finishTracks = async (level, stage) => {
    await QuranAttempt.collection.insertMany(
      [1, 2].map((ayah) => ({
        childId: child._id,
        familyId: child.familyId,
        level,
        surah: 1,
        ayah,
        clientAttemptId: randomUUID(),
        result: { decision: "accepted" },
        createdAt: new Date(),
      })),
    );
    await ArabicAttempt.collection.insertMany(
      ARABIC[stage].map(({ code }) => ({
        childId: child._id,
        stage,
        itemCode: code,
        correct: true,
        clientAttemptId: randomUUID(),
      })),
    );
  };

  it("opens only the level's lessons, and ends the bar at the XP of all its tasks", async () => {
    await plan("intermediate");
    await lesson("beginner");
    const current = await lesson("intermediate", ["one", "two"]);
    await lesson("intermediate");
    await story("intermediate");
    await lesson("advanced");

    const planets = (await call("/planet-progress")).json;
    assert.deepEqual(planets.progress.character, { completed: 0, total: 2 });
    assert.deepEqual(planets.progress.story, { completed: 0, total: 1 });
    assert.deepEqual(planets.level, {
      name: "intermediate",
      xp: 0,
      // the plan's 2 ayat, the words stage, three questions of 5 XP and a story of 15
      xpNeeded: 20 + words() + 15 + 15,
      complete: false,
      waitingForTeacher: false,
      last: false,
    });

    const opened = (await call("/character/lesson")).json.lesson;
    assert.equal(opened.id, String(current));
    const res = await call(`/character/questions/${opened.questions[0].code}/answer`, "POST", {
      clientAttemptId: randomUUID(),
      choice: "a",
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.reward.xp, 5);
    const { level } = (await call("/rewards")).json.rewards;
    assert.deepEqual([level.name, level.xp], ["intermediate", 5]);
  });

  it("waits for the teacher's level-ups once the bar is full, then moves up", async () => {
    await plan("intermediate");
    const one = await lesson("intermediate");
    const next = await story("advanced");
    await finish(one);
    await finishTracks("intermediate", "words");

    let { level } = (await call("/planet-progress")).json;
    assert.equal(level.xp, level.xpNeeded);
    assert.deepEqual(
      [level.name, level.complete, level.waitingForTeacher],
      ["intermediate", true, true],
    );

    // The teacher confirms the Quran and the Arabic level-ups (src/features/progress/controllers/levelUpController.js)
    await Child.updateOne({ _id: child._id }, { $set: { quranLevel: 4, arabicLevel: 4 } });
    ({ level } = (await call("/planet-progress")).json);
    assert.deepEqual([level.name, level.from, level.xp], ["advanced", "intermediate", 0]);
    const saved = await Child.findById(child.id).lean();
    assert.equal(saved.level, "advanced");
    assert.ok(saved.levelReachedAt);

    // The Story planet lists only the new level's stories
    const query = `childId=${child.id}&type=story&domain=future_skills`;
    const list = await api(`/content?${query}`, { token: parent.token });
    assert.equal(list.status, 200, JSON.stringify(list.json));
    assert.deepEqual(
      list.json.items.map((item) => item._id),
      [String(next)],
    );

    // A later placement test never takes the level back
    await setStartingLevel(child._id);
    assert.equal((await Child.findById(child.id).lean()).level, "advanced");
  });

  it("waits on a level with nothing to do, and stops at the last one", async () => {
    await Child.updateOne({ _id: child._id }, { $unset: { quranLevel: 1, arabicLevel: 1 } });
    assert.equal((await call("/planet-progress")).json.level.complete, false);
    await Child.updateOne({ _id: child._id }, { $set: { level: "advanced" } });
    await finish(await lesson("advanced"));
    const { level } = (await call("/planet-progress")).json;
    assert.deepEqual([level.name, level.complete, level.last], ["advanced", true, true]);
  });

  it("never moves a child up alone, with no track for a teacher to confirm", async () => {
    // Mousa, 2026-12-27: only the teacher moves a child up. No placement test, every lesson done
    await Child.updateOne(
      { _id: child._id },
      { $unset: { quranLevel: 1, arabicLevel: 1 }, $set: { level: "beginner" } },
    );
    await finish(await lesson("beginner"));
    const { level } = (await call("/planet-progress")).json;
    assert.deepEqual(
      [level.name, level.complete, level.waitingForTeacher],
      ["beginner", true, true],
    );
    assert.equal((await Child.findById(child.id).lean()).level, "beginner");
  });

  it("refuses the parent's change of a placed Quran or Arabic level", async () => {
    for (const field of ["quranLevel", "arabicLevel"]) {
      const changed = await call("", "PATCH", { [field]: 5 });
      assert.equal(changed.status, 409, field);
      assert.match(changed.json.message, /require teacher confirmation/);
    }
    const saved = await Child.findById(child.id).lean();
    assert.deepEqual([saved.quranLevel, saved.arabicLevel], [3, 2]);
    // The same level again changes nothing, and is fine
    assert.equal((await call("", "PATCH", { arabicLevel: 2 })).status, 200);
  });

  it("starts at the lower placement level, and a placement test sets it", async () => {
    await Child.updateOne({ _id: child._id }, { $set: { quranLevel: 0, arabicLevel: 4 } });
    await setStartingLevel(child._id);
    assert.equal((await Child.findById(child.id).lean()).level, "beginner");
  });

  it("names the older levels in the database (scripts/migrate-content-levels.js)", async () => {
    const old = await insert(4, { type: "lesson", domain: "faith" });
    await Competency.collection.insertOne({ _id: oid(), code: "LV-1", levels: [1, 2, 3] });
    const result = await migrateContentLevels(mongoose.connection.db);
    assert.equal(result.contents, 1);
    assert.equal((await Content.collection.findOne({ _id: old })).level, "advanced");
    const mapped = await Competency.collection.findOne({ code: "LV-1" });
    assert.deepEqual(mapped.levels, ["beginner", "intermediate"]);
    await Competency.collection.deleteOne({ code: "LV-1" });
  });
});
