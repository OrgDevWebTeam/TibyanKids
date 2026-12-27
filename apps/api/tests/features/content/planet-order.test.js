// Planets Content: each planet's content in the order the content admin gave it, and that children
// really get it in that order. Synthetic data only.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import Content from "../../../src/features/content/models/Content.js";
import DailyPlan from "../../../src/features/tasks/models/DailyPlan.js";
import PlanetOrder from "../../../src/features/content/models/PlanetOrder.js";
import LearnerProfile from "../../../src/features/progress/models/LearnerProfile.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import QuranLesson from "../../../src/features/quran/models/QuranLesson.js";
import StoryTask from "../../../src/features/tasks/models/StoryTask.js";
import { currentLesson } from "../../../src/features/quran/services/childLesson.js";
import { planFor } from "../../../src/features/tasks/services/dailyPlans.js";

describe("the order of a planet's content", () => {
  let author;
  let reviewer;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    await QuranLesson.init();
    author = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    parent = await registerParent();
    const made = await createChild(parent.token);
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    child = await Child.findById(made.id);
  });
  after(stopTestApp);
  beforeEach(async () => {
    for (const Model of [
      Content,
      PlanetOrder,
      QuranLesson,
      QuranAttempt,
      DailyPlan,
      LearnerProfile,
    ])
      await Model.deleteMany({});
  });

  const list = async (who = author) => api("/content/planets", { token: who.token });
  const ids = async (planet) => (await list()).json.planets[planet].map((item) => item.id);
  const save = (planet, items, who = author) =>
    api(`/content/planets/${planet}/order`, { method: "PUT", token: who.token, body: { items } });

  const words = (en) => ({ en, ar: "نص تجريبي" });
  let clock = Date.now() - 1e6;
  const publish = async (title, more = {}) => {
    const domain = more.domain ?? "faith";
    const found = await Content.create({
      title,
      type: "lesson",
      domain,
      ageBand: child.ageBand,
      level: "beginner",
      estimatedMinutes: 5,
      language: "en",
      competencies: [new mongoose.Types.ObjectId()],
      material: {
        format: domain,
        title: words(title),
        questions: [
          {
            code: "q1",
            prompt: words("Q"),
            choices: ["a", "b"].map((code) => ({ code, label: words(code) })),
            answer: "a",
          },
        ],
      },
      status: "published",
      reviewedBy: reviewer.id,
      approvedAt: new Date(),
      createdBy: author.id,
      ...more,
    });
    await Content.collection.updateOne(
      { _id: found._id },
      { $set: { createdAt: new Date((clock += 1000)) } },
    );
    return String(found._id);
  };

  it("is for the content team only", async () => {
    for (const who of [parent, reviewer]) {
      assert.equal((await list(who)).status, 403);
      assert.equal((await save("quran", ["1"], who)).status, 403);
    }
    assert.equal((await api("/content/planets")).status, 401);
  });

  it("changes which lesson a child gets next, and keeps a new version's place", async () => {
    const [a, b, c] = [await publish("A"), await publish("B"), await publish("C")];
    assert.deepEqual(await ids("faith"), [a, b, c]);
    assert.equal((await save("faith", [c, a, b])).status, 200);
    assert.deepEqual(await ids("faith"), [c, a, b]);

    await Child.updateOne({ _id: child._id }, { $unset: { faithLessonId: 1 } });
    const lesson = await api(`/children/${child._id}/faith/lesson`, { token: parent.token });
    assert.equal(lesson.json.lesson.id, c);

    // Its second version is still the first lesson; new content comes last
    await Content.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(c) },
      { $set: { status: "archived" } },
    );
    const second = await publish("C2", { rootId: c, version: 2 });
    const d = await publish("D");
    assert.deepEqual(await ids("faith"), [c, a, b, d]);
    assert.equal((await list()).json.planets.faith[0].contentId, second);
    assert.deepEqual(await ids("character"), []);

    const event = await AuditEvent.findOne({ action: "planet_order.saved" }).lean();
    assert.equal(event.meta.field, "faith");
  });

  it("orders the Story planet's stories for the child", async () => {
    const story = { type: "story", domain: "future_skills", material: undefined };
    const [a, b] = [await publish("A", story), await publish("B", story)];
    const forChild = async () =>
      (
        await api(`/content?childId=${child._id}&type=story&domain=future_skills`, {
          token: parent.token,
        })
      ).json.items.map((item) => item._id);
    assert.deepEqual(await ids("story"), [b, a]);
    assert.deepEqual(await forChild(), [b, a]);
    assert.equal((await save("story", [a, b])).status, 200);
    // At once, though families read the list from a cache
    assert.deepEqual(await forChild(), [a, b]);
  });

  it("refuses a wrong order, and one made before the content changed", async () => {
    const [a, b] = [await publish("A"), await publish("B")];
    for (const items of [[], [a, a], ["x"], "a"]) {
      assert.equal((await save("faith", items)).status, 400, JSON.stringify(items));
    }
    assert.equal((await save("faith", [a])).status, 409);
    assert.equal((await save("faith", [a, "f".repeat(24)])).status, 409);
    assert.equal((await save("arabic", [a, b])).status, 404);
    assert.equal(await PlanetOrder.countDocuments(), 0);
  });

  it("gives the surahs in the new order, without repeating or skipping one", async () => {
    assert.deepEqual(await ids("quran"), ["1", "108", "112", "113", "114"]);
    const day = (n) => new Date(Date.UTC(2026, 11, n, 12));
    const finish = async (n) => {
      const { lesson, none } = await currentLesson(child, day(n));
      if (!lesson) return none;
      for (let ayah = lesson.fromAyah; ayah <= lesson.toAyah; ayah += 1)
        await QuranAttempt.collection.insertOne({
          familyId: child.familyId,
          childId: child._id,
          clientAttemptId: randomUUID(),
          surah: lesson.surah,
          ayah,
          level: "beginner",
          result: { decision: "accepted", findings: [] },
          createdAt: new Date(),
        });
      await QuranLesson.updateOne({ _id: lesson._id }, { status: "done" });
      return `${lesson.surah}:${lesson.fromAyah}-${lesson.toAyah}`;
    };
    assert.equal(await finish(1), "1:1-5");
    assert.equal((await save("quran", ["114", "1", "108", "113", "112"])).status, 200);
    assert.equal(await finish(2), "114:1-5");
    // Finished surahs moved to the end do not end the lessons early
    assert.equal((await save("quran", ["112", "113", "108", "1", "114"])).status, 200);
    const rest = [];
    for (let n = 3; n <= 8; n += 1) rest.push(await finish(n));
    assert.deepEqual(rest, ["112:1-4", "113:1-5", "108:1-3", "1:6-7", "114:6-6", "plan_done"]);
  });

  it("plans the day's ayah in the new order", async () => {
    await save("quran", ["114", "1", "108", "113", "112"]);
    const plan = await planFor(child, { date: "2026-12-09" });
    assert.equal(plan.items.find((item) => item.kind === "ayah").surah, 114);
  });

  it("moves a Manners lesson to the Faith planet through a new version", async () => {
    const id = await publish("Kind words", {
      domain: "character",
      competencies: [],
      manners: { place: "home", situation: words("S"), goodManner: words("G") },
      arabic: { title: "كلمات" },
    });
    const made = await api(`/content/${id}/new-version`, { method: "POST", token: author.token });
    const draft = made.json.content._id;
    const { questions } = (await Content.findById(id).lean()).material;
    const body = {
      domain: "faith",
      pillars: ["faith"],
      manners: null,
      faith: { source: "hadith", reference: "Synthetic 1", learns: words("L") },
      material: { format: "faith", title: words("Kind words"), questions },
    };
    const changed = await api(`/content/${draft}`, { method: "PATCH", token: author.token, body });
    assert.equal(changed.status, 200, JSON.stringify(changed.json));
    const sent = await api(`/content/${draft}/submit-review`, {
      method: "PATCH",
      token: author.token,
    });
    assert.equal(sent.status, 200, JSON.stringify(sent.json));
    // Children keep it on Manners until it is approved and published
    assert.deepEqual(await ids("character"), [id]);
    const approved = await api(`/content/${draft}/approve`, {
      method: "PATCH",
      token: reviewer.token,
      body: { publishDate: new Date().toISOString().slice(0, 10) },
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.json));
    const published = await api(`/content/${draft}/publish`, {
      method: "PATCH",
      token: author.token,
    });
    assert.equal(published.status, 200, JSON.stringify(published.json));
    assert.deepEqual(await ids("character"), []);
    assert.deepEqual(await ids("faith"), [id]);
  });

  it("keeps finished lessons on the planet, played again in turn, new ones first", async () => {
    await Child.updateOne({ _id: child._id }, { $unset: { faithLessonId: 1 } });
    // Something left to do keeps the child at this level
    await publish("Kind words", { domain: "character" });
    const [a, b] = [await publish("A"), await publish("B")];
    const call = async (path, body) =>
      (
        await api(`/children/${child._id}/faith${path}`, {
          token: parent.token,
          ...(body ? { method: "POST", body } : {}),
        })
      ).json;
    const play = async () => {
      const { lesson } = await call("/lesson");
      const { reward } = await call(`/questions/${lesson.questions[0].code}/answer`, {
        choice: "a",
        clientAttemptId: randomUUID(),
      });
      return [lesson.id, reward.xp];
    };
    assert.deepEqual(
      [await play(), await play()],
      [
        [a, 5],
        [b, 5],
      ],
    );
    // Both are finished: the one played longest ago comes back, and gives no XP again
    assert.deepEqual(
      [await play(), await play(), await play()],
      [
        [a, 0],
        [b, 0],
        [a, 0],
      ],
    );
    // Leaving in the middle does not change which one is open
    assert.equal((await call("/lesson")).lesson.id, b);
    assert.equal((await call("/lesson")).lesson.id, b);
    assert.equal((await call(`/lesson?open=${a}`)).lesson.id, a);
    const c = await publish("C");
    assert.deepEqual(await play(), [c, 5]);
  });

  it("removes a lesson for good, with the newer version still in progress", async () => {
    const [a, b] = [await publish("A"), await publish("B")];
    const made = await api(`/content/${a}/new-version`, { method: "POST", token: author.token });
    const newer = made.json.content._id;
    const remove = (who) => api(`/content/${a}`, { method: "DELETE", token: who.token });
    assert.equal((await remove(parent)).status, 403);
    assert.equal((await remove(author)).status, 200);
    assert.deepEqual(await ids("faith"), [b]);
    assert.equal((await Content.findById(newer).lean()).status, "archived");
    assert.equal((await Content.findById(b).lean()).status, "published");
  });

  it("removes a story with its own task", async () => {
    const story = await publish("S", {
      type: "story",
      domain: "future_skills",
      material: undefined,
    });
    const more = { type: "task", level: undefined, material: undefined, taskText: "Do it." };
    const [own, other] = [await publish("T", more), await publish("U", more)];
    await StoryTask.collection.insertOne({
      storyId: new mongoose.Types.ObjectId(story),
      taskId: new mongoose.Types.ObjectId(own),
      secondTaskId: null,
      status: "published",
    });
    const gone = await api(`/content/${story}`, { method: "DELETE", token: author.token });
    assert.equal(gone.status, 200, JSON.stringify(gone.json));
    const status = async (id) => (await Content.findById(id).lean()).status;
    assert.deepEqual(
      [await status(story), await status(own), await status(other)],
      ["archived", "archived", "published"],
    );
  });
});
