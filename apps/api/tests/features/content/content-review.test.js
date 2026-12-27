import { approvalBody, scheduleToday } from "../../helpers/schedule.js";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import User from "../../../src/features/accounts/models/User.js";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";

describe("content review: approve, reject with notes, fix and send again", () => {
  let admin;
  let reviewer;
  let platformAdmin;
  let parent;
  let teacher;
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
  const patch = (path, token, body) => api(`/content/${path}`, { method: "PATCH", token, body });
  const submit = (id) => patch(`${id}/submit-review`, admin.token);
  const approve = (id, token = reviewer.token) => patch(`${id}/approve`, token, approvalBody());
  const reject = (id, notes = ["Fix the title"], token = reviewer.token) =>
    patch(`${id}/reject`, token, { notes });
  const publish = (id) => patch(`${id}/publish`, admin.token);
  const ok = async (request) => {
    const res = await request;
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json.content;
  };
  const inReview = async (overrides) => {
    const content = await create(overrides);
    await ok(submit(content._id));
    return content;
  };

  before(async () => {
    await startTestApp();
    admin = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    platformAdmin = await makeStaff("platform_admin");
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    await User.updateOne({ _id: reviewer.id }, { name: "Test Reviewer" });
    const competency = await Competency.create({
      domain: "character",
      code: "T-REVIEW",
      name: { ar: "كفاءة", en: "Test competency" },
    });
    competencyId = String(competency._id);
  });
  after(stopTestApp);

  it("approved content has its own status, and can then be published", async () => {
    const { _id } = await inReview();
    const approved = await ok(approve(_id));
    assert.equal(approved.status, "approved");
    assert.equal(approved.reviewedBy, reviewer.id);
    assert.ok(approved.approvedAt);

    // It cannot change after the approval
    assert.equal((await patch(_id, admin.token, { title: "Changed" })).status, 409);
    assert.equal((await approve(_id)).status, 409);

    const list = await api("/content?status=approved", { token: admin.token });
    assert.ok(list.json.items.some((item) => item._id === _id));
    await scheduleToday(_id, reviewer);
    assert.equal((await ok(publish(_id))).status, "published");
  });

  it("rejected content carries the notes, can be fixed, sent again and approved", async () => {
    const { _id } = await inReview();
    const notes = ["Shorten the title", "The question is not clear"];
    const rejected = await ok(reject(_id, notes));
    assert.equal(rejected.status, "rejected");
    assert.deepEqual(rejected.rejection.notes, notes);
    assert.deepEqual(rejected.rejection.by, { id: reviewer.id, name: "Test Reviewer" });
    assert.ok(rejected.rejection.at);
    assert.equal((await publish(_id)).status, 409);

    const fixed = await ok(patch(_id, admin.token, { title: "Honesty" }));
    assert.equal(fixed.status, "rejected");

    // The reviewer still sees what was asked for
    const again = await ok(submit(_id));
    assert.equal(again.status, "in_review");
    assert.deepEqual(again.rejection.notes, notes);

    assert.equal((await ok(approve(_id))).rejection, null);
    await scheduleToday(_id, reviewer);
    assert.equal((await ok(publish(_id))).title, "Honesty");
  });

  it("approved content can be sent back until it is published, and loses its approval", async () => {
    const { _id } = await inReview();
    await ok(approve(_id));
    const back = await ok(reject(_id));
    assert.equal(back.status, "rejected");
    assert.equal(back.reviewedBy, undefined);
    assert.equal(back.approvedAt, undefined);

    await ok(submit(_id));
    assert.equal((await publish(_id)).status, 409);
    await ok(approve(_id));
    await scheduleToday(_id, reviewer);
    await ok(publish(_id));
    assert.equal((await reject(_id)).status, 409);
  });

  it("only content in review or approved can be rejected", async () => {
    const { _id } = await create();
    assert.equal((await reject(_id)).status, 409);
    await ok(submit(_id));
    await ok(reject(_id));
    assert.equal((await reject(_id)).status, 409);
    assert.equal((await reject("64b7f0c2a1b2c3d4e5f60718")).status, 404);
  });

  it("a rejection needs 1 to 10 short notes", async () => {
    const { _id } = await inReview();
    for (const notes of [undefined, [], ["  "], ["x".repeat(501)], Array(11).fill("x"), "x"]) {
      const res = await patch(`${_id}/reject`, reviewer.token, { notes });
      assert.equal(res.status, 400, JSON.stringify(notes)?.slice(0, 40));
    }
    assert.equal((await Content.findById(_id)).status, "in_review");
  });

  it("only a reviewer or a platform admin can reject", async () => {
    const { _id } = await inReview();
    for (const user of [admin, teacher, parent]) {
      assert.equal((await reject(_id, ["No"], user.token)).status, 403);
    }
    await ok(reject(_id, ["No"], platformAdmin.token));
  });

  it("nobody approves their own content, and the attempt is audited", async () => {
    const made = await api("/content", {
      method: "POST",
      token: platformAdmin.token,
      body: {
        title: "Own",
        type: "lesson",
        ageBand: "6-8",
        domain: "character",
        level: 1,
        estimatedMinutes: 5,
        competencies: [competencyId],
      },
    });
    const id = made.json.content._id;
    await ok(submit(id));
    assert.equal((await approve(id, platformAdmin.token)).status, 403);
    assert.equal((await Content.findById(id)).status, "in_review");
    assert.equal(await AuditEvent.countDocuments({ action: "access.denied", targetId: id }), 1);
    assert.equal(await AuditEvent.countDocuments({ action: "content.approved", targetId: id }), 0);
  });

  it("sending, rejecting and approving are audited, without the notes", async () => {
    const { _id } = await inReview();
    await ok(reject(_id, ["A private note"]));
    await ok(submit(_id));
    await ok(approve(_id));

    const events = await AuditEvent.find({ targetId: _id }).sort({ _id: 1 }).lean();
    assert.deepEqual(
      events.map((event) => [event.action, String(event.actorId)]),
      [
        ["content.created", admin.id],
        ["content.submitted", admin.id],
        ["content.rejected", reviewer.id],
        ["content.submitted", admin.id],
        ["content.approved", reviewer.id],
      ],
    );
    assert.ok(!JSON.stringify(events).includes("A private note"));
  });

  it("Quran and faith content always needs an approval, even if the author says no", async () => {
    for (const domain of ["quran", "faith"]) {
      // A story is always on the Story planet
      for (const type of ["lesson", "activity"]) {
        const content = await create({ domain, type, reviewRequired: false });
        assert.equal(content.reviewRequired, true, `${domain} ${type}`);

        const off = await ok(patch(content._id, admin.token, { reviewRequired: false }));
        assert.equal(off.reviewRequired, true);
        assert.equal((await publish(content._id)).status, 409);
      }
    }

    // A draft from before the rule, saved without it
    const old = await create({ domain: "quran" });
    await Content.updateOne({ _id: old._id }, { $set: { reviewRequired: false } });
    assert.equal((await publish(old._id)).status, 409);

    // Moving an ordinary draft to the Quran domain brings the rule with it
    const moved = await create({ reviewRequired: false });
    assert.equal(moved.reviewRequired, false);
    assert.equal(
      (await ok(patch(moved._id, admin.token, { domain: "quran" }))).reviewRequired,
      true,
    );

    // Other content can still be published without a review
    await ok(publish((await create())._id));
  });

  it("content approved before the approved status existed can still be published", async () => {
    const { _id } = await inReview();
    await Content.updateOne({ _id }, { $set: { reviewedBy: reviewer.id, approvedAt: new Date() } });
    assert.equal((await ok(publish(_id))).status, "published");
  });

  it("a new version waits while one is approved or rejected", async () => {
    const first = await create();
    await ok(publish(first._id));
    const newVersion = () =>
      api(`/content/${first._id}/new-version`, { method: "POST", token: admin.token });
    const second = (await newVersion()).json.content;

    await ok(submit(second._id));
    await ok(reject(second._id));
    assert.equal((await newVersion()).status, 409);
    await ok(submit(second._id));
    await ok(approve(second._id));
    assert.equal((await newVersion()).status, 409);
  });

  it("families and teachers never see unpublished content or a rejection", async () => {
    const { _id } = await inReview();
    await ok(reject(_id));
    assert.equal((await api(`/content/${_id}`, { token: parent.token })).status, 404);
    await ok(submit(_id));
    await ok(approve(_id));
    assert.equal((await api(`/content/${_id}`, { token: parent.token })).status, 404);
    await scheduleToday(_id, reviewer);
    await ok(publish(_id));

    for (const reader of [parent, teacher]) {
      const res = await api(`/content/${_id}`, { token: reader.token });
      assert.equal(res.status, 200);
      assert.ok(!("rejection" in res.json.content));
    }
  });
});
