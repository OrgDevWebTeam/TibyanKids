import { approvalBody } from "../../helpers/schedule.js";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import User from "../../../src/features/accounts/models/User.js";
import { startTestApp, stopTestApp, api, makeStaff } from "../../helpers/api.js";

// In review (tibyan v2, "content admin" · In review): what the signed-in person sent to review,
// in tabs with their counts, and the reviewer's notes on what was rejected. Synthetic data.

describe("content sent to review", () => {
  let author;
  let other;
  let reviewer;
  let competencyId;

  const create = async (token, overrides = {}) => {
    const res = await api("/content", {
      method: "POST",
      token,
      body: {
        title: "Honesty challenge",
        type: "lesson",
        ageBand: "6-8",
        language: "ar",
        domain: "character",
        level: 1,
        estimatedMinutes: 10,
        competencies: [competencyId],
        ...overrides,
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return res.json.content._id;
  };
  const patch = (path, token, body) => api(`/content/${path}`, { method: "PATCH", token, body });
  const ok = async (request) => {
    const res = await request;
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json.content;
  };
  const sent = async (token, title) => {
    const id = await create(token, { title });
    await ok(patch(`${id}/submit-review`, token));
    return id;
  };
  const list = async (query = "") => {
    const res = await api(`/content/sent?limit=100${query}`, { token: author.token });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json;
  };
  const ids = (body) => body.items.map((item) => item._id);

  before(async () => {
    await startTestApp();
    author = await makeStaff("content_admin");
    other = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    await User.updateOne({ _id: reviewer.id }, { name: "Test Reviewer" });
    const competency = await Competency.create({
      domain: "character",
      code: "T-SENT",
      name: { ar: "كفاءة", en: "Test competency" },
    });
    competencyId = String(competency._id);
  });
  after(stopTestApp);

  it("lists only what the person sent, with the tabs' counts", async () => {
    const waiting = await sent(author.token, "Being honest");
    const approved = await sent(author.token, "Wudu step by step");
    await ok(patch(`${approved}/approve`, reviewer.token, approvalBody()));
    const rejected = await sent(author.token, "Keep a small promise");
    await ok(patch(`${rejected}/reject`, reviewer.token, { notes: ["Use a simpler word"] }));
    const draft = await create(author.token, { title: "Not sent yet" });
    const theirs = await sent(other.token, "Someone else's lesson");

    const all = await list();
    assert.deepEqual(new Set(ids(all)), new Set([waiting, approved, rejected]));
    assert.ok(!ids(all).includes(draft));
    assert.ok(!ids(all).includes(theirs));
    assert.deepEqual(all.counts, { all: 3, in_review: 1, approved: 1, rejected: 1 });
    assert.equal(all.total, 3);

    assert.deepEqual(ids(await list("&tab=in_review")), [waiting]);
    assert.deepEqual(ids(await list("&tab=approved")), [approved]);
    const onlyRejected = await list("&tab=rejected");
    assert.deepEqual(ids(onlyRejected), [rejected]);
    // The counts stay the same in every tab
    assert.deepEqual(onlyRejected.counts, all.counts);

    // The reviewer's notes and name come with rejected content
    const [row] = onlyRejected.items;
    assert.deepEqual(row.rejection.notes, ["Use a simpler word"]);
    assert.equal(row.rejection.by.name, "Test Reviewer");
    assert.ok(row.submittedAt);

    await Content.deleteMany({ _id: { $in: [waiting, approved, rejected, draft, theirs] } });
  });

  it("keeps approved content in Approved once it is published", async () => {
    const id = await sent(author.token, "Make wudu with a grown-up");
    await ok(patch(`${id}/approve`, reviewer.token, approvalBody()));
    await Content.updateOne({ _id: id }, { status: "published" });
    // Published without a review is not something that was sent
    const unreviewed = await create(author.token, { title: "Published straight away" });
    await Content.updateOne({ _id: unreviewed }, { status: "published" });

    assert.deepEqual(ids(await list("&tab=approved")), [id]);
    await Content.deleteMany({ _id: { $in: [id, unreviewed] } });
  });

  it("finds by title or code, by type and by the day it was sent, newest first", async () => {
    const older = await sent(author.token, "Dua before sleeping");
    await Content.updateOne(
      { _id: older },
      { submittedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) },
    );
    const newer = await sent(author.token, "Read five signs");
    const { code } = await Content.findById(newer).lean();

    assert.deepEqual(ids(await list()), [newer, older]);
    assert.deepEqual(ids(await list("&search=dua")), [older]);
    assert.deepEqual(ids(await list(`&search=${code.toLowerCase()}`)), [newer]);
    assert.deepEqual(ids(await list("&submittedWithinDays=7")), [newer]);
    assert.deepEqual(ids(await list("&type=story")), []);
    assert.deepEqual(ids(await list("&domain=character")), [newer, older]);
    assert.deepEqual(ids(await list("&domain=faith")), []);
    await Content.deleteMany({ _id: { $in: [older, newer] } });
  });

  it("refuses wrong filters and people who are not on the content team", async () => {
    assert.equal((await api("/content/sent?tab=draft", { token: author.token })).status, 400);
    assert.equal(
      (await api("/content/sent?submittedWithinDays=3", { token: author.token })).status,
      400,
    );
    assert.equal((await api("/content/sent", { token: reviewer.token })).status, 403);
    assert.equal((await api("/content/sent")).status, 401);
  });
});
