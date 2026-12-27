import { approvalBody, scheduleToday } from "../../helpers/schedule.js";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import User from "../../../src/features/accounts/models/User.js";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";

const COMPETENCY = {
  code: "competency_missing",
  field: "competencies",
  message: "Add at least one competency",
};
const APPROVAL = {
  code: "approval_missing",
  field: null,
  message: "A reviewer must approve it first",
};

describe("what stops content, and its history", () => {
  let admin;
  let reviewer;
  let teacher;
  let parent;
  let competencyId;

  const create = async (overrides = {}) => {
    const res = await api("/content", {
      method: "POST",
      token: admin.token,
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
    return res.json.content;
  };
  const patch = (path, user, body) =>
    api(`/content/${path}`, { method: "PATCH", token: user.token, body });
  const ok = async (request) => {
    const res = await request;
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json;
  };
  const problems = async (id) => {
    const { submit, publish } = await ok(api(`/content/${id}/problems`, { token: admin.token }));
    return { submit, publish };
  };
  const history = (id, user = admin, query = "") =>
    api(`/content/${id}/history${query}`, { token: user.token });

  before(async () => {
    await startTestApp();
    admin = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    await User.updateOne({ _id: admin.id }, { name: "Test Admin" });
    await User.updateOne({ _id: reviewer.id }, { name: "Test Reviewer" });
    const competency = await Competency.create({
      domain: "character",
      code: "T-HISTORY",
      name: { ar: "كفاءة", en: "Test competency" },
    });
    competencyId = String(competency._id);
  });
  after(stopTestApp);

  describe("the problems", () => {
    it("are all listed at once, and go away one by one", async () => {
      const { _id } = await create({ domain: "quran", competencies: [] });
      assert.deepEqual(await problems(_id), {
        submit: [COMPETENCY],
        publish: [COMPETENCY, APPROVAL],
      });

      await ok(patch(_id, admin, { competencies: [competencyId] }));
      assert.deepEqual(await problems(_id), { submit: [], publish: [APPROVAL] });

      await ok(patch(`${_id}/submit-review`, admin));
      await ok(patch(`${_id}/approve`, reviewer, approvalBody()));
      assert.deepEqual((await problems(_id)).publish, []);
      await scheduleToday(_id, reviewer);
      assert.deepEqual(await problems(_id), { submit: [], publish: [] });
      await ok(patch(`${_id}/publish`, admin));
      assert.deepEqual(await problems(_id), { submit: [], publish: [] });
    });

    it("leave refused content in draft and audit the failed publication", async () => {
      const { _id } = await create({ domain: "faith", competencies: [] });

      const submitted = await patch(`${_id}/submit-review`, admin);
      assert.equal(submitted.status, 409);
      assert.deepEqual(submitted.json.problems, [COMPETENCY]);

      const published = await patch(`${_id}/publish`, admin);
      assert.equal(published.status, 409);
      assert.deepEqual(published.json.problems, [COMPETENCY, APPROVAL]);

      assert.equal((await Content.findById(_id)).status, "draft");
      assert.deepEqual(
        (await AuditEvent.find({ targetId: _id }).sort({ _id: 1 })).map((event) => [
          event.action,
          event.result,
        ]),
        [
          ["content.created", "success"],
          ["content.published", "failure"],
        ],
      );
    });
  });

  describe("the history", () => {
    it("says who did what to which version, the newest first", async () => {
      const first = await create();
      await ok(patch(first._id, admin, { title: "A private title", level: 2 }));
      await ok(patch(`${first._id}/reviewer`, admin, { reviewerId: reviewer.id }));
      await ok(patch(`${first._id}/submit-review`, admin));
      await ok(patch(`${first._id}/reject`, reviewer, { notes: ["A private note"] }));
      await ok(patch(`${first._id}/submit-review`, admin));
      await ok(patch(`${first._id}/approve`, reviewer, approvalBody()));
      await scheduleToday(first._id, reviewer);
      await ok(patch(`${first._id}/publish`, admin));
      const made = await api(`/content/${first._id}/new-version`, {
        method: "POST",
        token: admin.token,
      });

      // The same history from either version
      for (const id of [first._id, made.json.content._id]) {
        const { events, next } = await ok(history(id));
        assert.equal(next, null);
        assert.deepEqual(
          events.map((event) => [event.action, event.version, event.by.name, event.role]),
          [
            ["content.version_created", 2, "Test Admin", "content_admin"],
            ["content.published", 1, "Test Admin", "content_admin"],
            ["content.updated", 1, "Test Reviewer", "reviewer"],
            ["content.approved", 1, "Test Reviewer", "reviewer"],
            ["content.submitted", 1, "Test Admin", "content_admin"],
            ["content.rejected", 1, "Test Reviewer", "reviewer"],
            ["content.submitted", 1, "Test Admin", "content_admin"],
            ["content.reviewer_changed", 1, "Test Admin", "content_admin"],
            ["content.updated", 1, "Test Admin", "content_admin"],
            ["content.created", 1, "Test Admin", "content_admin"],
          ],
        );
        assert.deepEqual(events.at(-2).fields.toSorted(), ["level", "title"]);
        assert.ok(!JSON.stringify(events).includes("private"));
      }
    });

    it("never shows who reported the content", async () => {
      const { _id } = await create();
      await ok(patch(`${_id}/publish`, admin));
      const reported = await api(`/content/${_id}/reports`, {
        method: "POST",
        token: parent.token,
        body: { reason: "incorrect" },
      });
      assert.equal(reported.status, 201);
      await ok(patch(`reports/${reported.json.report.id}`, admin, { status: "fixed" }));

      const { events } = await ok(history(_id));
      assert.deepEqual(
        events.map((event) => event.action),
        ["content.report_decided", "content.published", "content.created"],
      );
      assert.ok(!JSON.stringify(events).includes(parent.userId));
    });

    it("comes in pages, and keeps the role of an account that no longer exists", async () => {
      const { _id } = await create();
      await AuditEvent.insertMany(
        Array.from({ length: 55 }, () => ({
          actorId: new mongoose.Types.ObjectId(),
          actorRole: "content_admin",
          action: "content.updated",
          result: "success",
          targetType: "Content",
          targetId: _id,
          meta: { field: "title" },
        })),
      );

      const first = await ok(history(_id));
      assert.equal(first.events.length, 50);
      assert.equal(first.events[0].by, null);
      assert.equal(first.events[0].role, "content_admin");

      const second = await ok(history(_id, admin, `?before=${first.next}`));
      assert.equal(second.events.length, 6);
      assert.equal(second.next, null);
      assert.equal(second.events.at(-1).action, "content.created");
      assert.equal((await history(_id, admin, "?before=x")).status, 400);
    });
  });

  it("are both for the content team only", async () => {
    const { _id } = await create();
    const missing = new mongoose.Types.ObjectId().toString();
    for (const path of ["problems", "history"]) {
      assert.equal((await api(`/content/${_id}/${path}`, { token: reviewer.token })).status, 200);
      assert.equal((await api(`/content/${missing}/${path}`, { token: admin.token })).status, 404);
      for (const user of [parent, teacher]) {
        assert.equal((await api(`/content/${_id}/${path}`, { token: user.token })).status, 403);
      }
    }
  });
});
