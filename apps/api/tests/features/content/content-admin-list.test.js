import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import StoryTask from "../../../src/features/tasks/models/StoryTask.js";
import { startTestApp, stopTestApp, api, makeStaff, registerParent } from "../../helpers/api.js";
import { backfillContentCodes } from "../../../scripts/backfill-content-codes.js";
import { approvalBody } from "../../helpers/schedule.js";

// The content admin's Content page (tibyan v2, "content admin"): each piece of content has a
// readable code (CW-0124), and the list finds it by title or code, level, competency and when it
// was last edited, newest edit first.
describe("the content team's list", () => {
  let author;
  let reviewer;
  let parent;

  const create = async (overrides = {}) => {
    const res = await api("/content", {
      method: "POST",
      token: author.token,
      body: {
        title: "Lesson",
        type: "lesson",
        ageBand: "6-8",
        language: "en",
        domain: "arabic",
        level: "beginner",
        estimatedMinutes: 10,
        ...overrides,
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return res.json.content;
  };
  const list = async (query, token = author.token) => {
    const res = await api(`/content?${new URLSearchParams(query)}`, { token });
    return res;
  };
  const titles = (res) => res.json.items.map((item) => item.title);

  before(async () => {
    await startTestApp();
    author = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    parent = await registerParent();
  });

  after(stopTestApp);

  it("gives new content the next code, and the client cannot choose one", async () => {
    const first = await create({ title: "Coded one" });
    const second = await create({ title: "Coded two" });
    assert.match(first.code, /^CW-\d{4}$/);
    assert.equal(Number(second.code.slice(3)), Number(first.code.slice(3)) + 1);

    const chosen = await api("/content", {
      method: "POST",
      token: author.token,
      body: { title: "Mine", type: "lesson", code: "CW-9999" },
    });
    assert.equal(chosen.status, 400);
  });

  it("keeps the code in a new version", async () => {
    const competency = await Competency.create({
      domain: "arabic",
      code: "T-LIST",
      name: { ar: "كفاءة", en: "Test competency" },
    });
    const first = await create({ title: "Versioned", competencies: [String(competency._id)] });
    const act = (action, token, body) =>
      api(`/content/${first._id}/${action}`, { method: "PATCH", token, body });
    const sent = await act("submit-review", author.token);
    assert.equal(sent.status, 200, JSON.stringify(sent.json));
    const approved = await act("approve", reviewer.token, approvalBody());
    assert.equal(approved.status, 200, JSON.stringify(approved.json));
    const published = await api(`/content/${first._id}/publish`, {
      method: "PATCH",
      token: author.token,
    });
    assert.equal(published.status, 200, JSON.stringify(published.json));
    const next = await api(`/content/${first._id}/new-version`, {
      method: "POST",
      token: author.token,
    });
    assert.equal(next.status, 201, JSON.stringify(next.json));
    assert.equal(next.json.content.version, 2);
    assert.equal(next.json.content.code, first.code);
  });

  it("finds content by words of its title or by its code, in any case", async () => {
    const sparrow = await create({ title: "The sparrow and the well" });
    await create({ title: "Sham plants a seed" });

    assert.deepEqual(titles(await list({ search: "SPARROW" })), ["The sparrow and the well"]);
    assert.deepEqual(titles(await list({ search: sparrow.code.toLowerCase() })), [
      "The sparrow and the well",
    ]);
    // Regex characters are only letters
    assert.equal((await list({ search: ".*" })).json.total, 0);
  });

  it("filters by level and competency", async () => {
    await create({
      title: "Level two",
      level: "intermediate",
      domain: "faith",
      pillars: ["faith"],
    });
    await create({
      title: "Level one",
      level: "beginner",
      domain: "character",
      pillars: ["character"],
    });

    const byLevel = titles(await list({ level: "intermediate" }));
    assert.ok(byLevel.includes("Level two"));
    assert.ok(!byLevel.includes("Level one"));

    const byPillar = titles(await list({ pillar: "character" }));
    assert.ok(byPillar.includes("Level one"));
    assert.ok(!byPillar.includes("Level two"));

    assert.equal((await list({ pillar: "sports" })).status, 400);
  });

  it("filters by language", async () => {
    await create({ title: "In Arabic", language: "ar" });
    const arabic = await list({ language: "ar" });
    assert.deepEqual(titles(arabic), ["In Arabic"]);
    const english = await list({ language: "en", search: "In Arabic" });
    assert.deepEqual(titles(english), []);
  });

  it("lists the newest edit first, and only what was edited in the last days", async () => {
    const old = await create({ title: "Edited long ago" });
    const recent = await create({ title: "Edited now" });
    const longAgo = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    await Content.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(old._id) },
      { $set: { updatedAt: longAgo } },
    );
    await api(`/content/${old._id}`, {
      method: "PATCH",
      token: author.token,
      body: { description: "touched" },
    });
    await Content.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(recent._id) },
      { $set: { updatedAt: longAgo } },
    );

    const edited = titles(await list({ sort: "edited", limit: 100 }));
    assert.ok(edited.indexOf("Edited long ago") < edited.indexOf("Edited now"));

    const thisWeek = titles(await list({ editedWithinDays: 7, limit: 100 }));
    assert.ok(thisWeek.includes("Edited long ago"));
    assert.ok(!thisWeek.includes("Edited now"));

    assert.equal((await list({ editedWithinDays: 3 })).status, 400);
  });

  it("keeps a parent to published content when they search", async () => {
    await create({ title: "Unpublished secret draft" });
    const res = await list({ search: "secret" }, parent.token);
    assert.equal(res.status, 200);
    assert.equal(res.json.total, 0);
  });

  it("gives older content codes, one per piece of content (scripts/backfill-content-codes.js)", async () => {
    const rootId = new mongoose.Types.ObjectId();
    const base = {
      title: "Before codes",
      type: "lesson",
      ageBand: "6-8",
      language: "en",
      level: "beginner",
      estimatedMinutes: 5,
      status: "archived",
      createdBy: new mongoose.Types.ObjectId(),
    };
    await Content.collection.insertMany([
      { ...base, _id: rootId, version: 1, createdAt: new Date(0) },
      { ...base, rootId, version: 2, createdAt: new Date(1) },
    ]);

    const result = await backfillContentCodes(mongoose.connection.db);
    assert.equal(result.given, 2);
    const versions = await Content.collection
      .find({ $or: [{ _id: rootId }, { rootId }] })
      .toArray();
    assert.equal(new Set(versions.map((v) => v.code)).size, 1);
    assert.match(versions[0].code, /^CW-\d{4}$/);

    assert.equal((await backfillContentCodes(mongoose.connection.db)).given, 0);
  });

  // Planets Content: the Faith and Manners lessons together
  it("lists the content of several domains at once", async () => {
    await create({ title: "Planets faith", domain: "faith" });
    await create({ title: "Planets manners", domain: "character" });
    await create({ title: "Planets arabic", domain: "arabic" });

    const both = await list({ search: "Planets", domains: "faith,character", sort: "edited" });
    assert.equal(both.status, 200, JSON.stringify(both.json));
    assert.deepEqual(titles(both), ["Planets manners", "Planets faith"]);
    const one = await list({ search: "Planets", domains: "arabic" });
    assert.deepEqual(titles(one), ["Planets arabic"]);
  });

  it("lists published, waiting and sent back content together, and only published to a family", async () => {
    for (const status of ["draft", "in_review", "approved", "rejected", "published"]) {
      const { _id } = await create({ title: `Status ${status}` });
      await Content.updateOne({ _id }, { $set: { status } });
    }
    const query = { search: "Status", statuses: "published,in_review,approved,rejected" };
    assert.deepEqual(titles(await list(query)).sort(), [
      "Status approved",
      "Status in_review",
      "Status published",
      "Status rejected",
    ]);
    assert.deepEqual(titles(await list({ search: "Status", statuses: "rejected" })), [
      "Status rejected",
    ]);
    assert.deepEqual(titles(await list(query, parent.token)), ["Status published"]);
    assert.equal((await list({ statuses: "published,lost" })).status, 400);
    assert.equal((await list({ statuses: "published", status: "draft" })).status, 400);
  });

  it("refuses an unknown domain, an empty list, and domain with domains", async () => {
    for (const query of [
      { domains: "faith,stars" },
      { domains: "" },
      { domains: "faith", domain: "faith" },
    ]) {
      assert.equal((await list(query)).status, 400, JSON.stringify(query));
    }
  });

  // Missions: "MS-0027 · Story: The dinner table", and "After the story" for its first mission
  it("names the story each mission belongs to, and which one comes after it", async () => {
    const mission = (title) => create({ title, type: "task", domain: "character" });
    const after = await mission("Missions after");
    const second = await mission("Missions second");
    await mission("Missions alone");
    const story = await create({
      title: "The dinner table",
      type: "story",
      domain: "future_skills",
    });
    await StoryTask.collection.insertOne({
      storyId: new mongoose.Types.ObjectId(story._id),
      taskId: new mongoose.Types.ObjectId(after._id),
      secondTaskId: new mongoose.Types.ObjectId(second._id),
      status: "draft",
      createdAt: new Date(),
    });

    const res = await list({ search: "Missions", type: "task" });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const stories = Object.fromEntries(res.json.items.map((item) => [item.title, item.story]));
    assert.deepEqual(stories["Missions after"], {
      id: story._id,
      title: "The dinner table",
      status: "draft",
      after: true,
    });
    assert.deepEqual(stories["Missions second"], {
      id: story._id,
      title: "The dinner table",
      status: "draft",
      after: false,
    });
    assert.equal(stories["Missions alone"], null);

    const family = await list({ search: "Missions", type: "task" }, parent.token);
    assert.ok(family.json.items.every((item) => !("story" in item)));
  });
});
