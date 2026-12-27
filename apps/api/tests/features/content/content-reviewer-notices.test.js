import { approvalBody, scheduleToday } from "../../helpers/schedule.js";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import User from "../../../src/features/accounts/models/User.js";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";

describe("the chosen reviewer, and what the author is told", () => {
  let author;
  let otherAdmin;
  let reviewer;
  let secondReviewer;
  let platformAdmin;
  let teacher;
  let parent;
  let competencyId;

  const create = async (overrides = {}, user = author) => {
    const res = await api("/content", {
      method: "POST",
      token: user.token,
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
  const act = (id, action, user, body) =>
    api(`/content/${id}/${action}`, { method: "PATCH", token: user.token, body });
  const ok = async (request) => {
    const res = await request;
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json.content;
  };
  const choose = (id, reviewerId, user = author) => act(id, "reviewer", user, { reviewerId });
  const inbox = async (contentId, user = author) => {
    const res = await api("/notifications", { token: user.token });
    return res.json.notifications.filter((notice) => notice.contentId === contentId);
  };

  before(async () => {
    await startTestApp();
    author = await makeStaff("content_admin");
    otherAdmin = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    secondReviewer = await makeStaff("reviewer");
    platformAdmin = await makeStaff("platform_admin");
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    await User.updateOne({ _id: reviewer.id }, { name: "Amal Reviewer" });
    await User.updateOne({ _id: secondReviewer.id }, { name: "Basel Reviewer" });
    const competency = await Competency.create({
      domain: "character",
      code: "T-NOTICE",
      name: { ar: "كفاءة", en: "Test competency" },
    });
    competencyId = String(competency._id);
  });
  after(stopTestApp);

  describe("the reviewer", () => {
    it("is chosen from the active reviewers, listed by name without their email", async () => {
      const away = await makeStaff("reviewer");
      await User.updateOne({ _id: away.id }, { status: "suspended" });

      const res = await api("/content/reviewers", { token: author.token });
      assert.equal(res.status, 200);
      assert.deepEqual(res.json.reviewers, [
        { id: reviewer.id, name: "Amal Reviewer", role: "reviewer" },
        { id: secondReviewer.id, name: "Basel Reviewer", role: "reviewer" },
        { id: platformAdmin.id, name: "platform_admin", role: "platform_admin" },
      ]);
      assert.equal((await choose((await create())._id, away.id)).status, 400);
    });

    it("can be chosen, changed while in review, and taken away", async () => {
      const content = await create();
      assert.equal(content.assignedReviewer, null);

      const chosen = await ok(choose(content._id, reviewer.id));
      assert.deepEqual(chosen.assignedReviewer, { id: reviewer.id, name: "Amal Reviewer" });
      // Choosing a reviewer is not an edit of the content
      assert.equal(chosen.updatedAt, content.updatedAt);

      await ok(act(content._id, "submit-review", author));
      const changed = await ok(choose(content._id, secondReviewer.id, otherAdmin));
      assert.equal(changed.assignedReviewer.name, "Basel Reviewer");
      assert.equal((await ok(choose(content._id, null))).assignedReviewer, null);

      assert.equal(
        await AuditEvent.countDocuments({
          action: "content.reviewer_changed",
          targetId: content._id,
        }),
        3,
      );
    });

    it("does not stop another reviewer from deciding, and is fixed after the approval", async () => {
      const { _id } = await create();
      await ok(choose(_id, reviewer.id));
      await ok(act(_id, "submit-review", author));
      const approved = await ok(act(_id, "approve", secondReviewer, approvalBody()));
      assert.equal(approved.reviewedBy, secondReviewer.id);
      assert.equal(approved.assignedReviewer.id, reviewer.id);
      assert.equal((await choose(_id, secondReviewer.id)).status, 409);
    });

    it("must be able to review, and cannot be the author", async () => {
      const { _id } = await create();
      for (const id of [teacher.id, otherAdmin.id, "64b7f0c2a1b2c3d4e5f60718", "x"]) {
        assert.equal((await choose(_id, id)).status, 400, id);
      }
      assert.equal((await act(_id, "reviewer", author, {})).status, 400);

      const own = await create({}, platformAdmin);
      assert.equal((await choose(own._id, platformAdmin.id)).status, 409);
    });

    it("is chosen by the content admins only, and never shown to families or teachers", async () => {
      const { _id } = await create();
      for (const user of [reviewer, teacher, parent]) {
        assert.equal((await choose(_id, reviewer.id, user)).status, 403);
      }
      for (const user of [teacher, parent]) {
        assert.equal((await api("/content/reviewers", { token: user.token })).status, 403);
      }

      await ok(choose(_id, reviewer.id));
      await ok(act(_id, "publish", author));
      for (const user of [teacher, parent]) {
        const res = await api(`/content/${_id}`, { token: user.token });
        assert.equal(res.status, 200);
        assert.ok(!("assignedReviewer" in res.json.content));
      }
    });
  });

  describe("the chosen reviewer", () => {
    const requests = async (contentId, user) =>
      (await inbox(contentId, user)).map((notice) => [notice.type, notice.title.en]);
    const WAITING = ["content_review_requested", '"Honesty challenge" is waiting for your review'];

    it("is told each time the content is sent to review, and not before", async () => {
      const { _id } = await create();
      await ok(choose(_id, reviewer.id));
      assert.deepEqual(await requests(_id, reviewer), []);

      await ok(act(_id, "submit-review", author));
      assert.deepEqual(await requests(_id, reviewer), [WAITING]);
      const [notice] = await inbox(_id, reviewer);
      assert.match(notice.title.ar, /بانتظار مراجعتك/);

      await ok(act(_id, "reject", reviewer, { notes: ["Shorten it"] }));
      await ok(act(_id, "submit-review", author));
      assert.deepEqual(await requests(_id, reviewer), [WAITING, WAITING]);
      assert.deepEqual(await requests(_id, secondReviewer), []);
    });

    it("is told when chosen during the review, only once", async () => {
      const { _id } = await create();
      await ok(act(_id, "submit-review", author));
      await ok(choose(_id, secondReviewer.id));
      await ok(choose(_id, secondReviewer.id));
      await ok(choose(_id, null));
      assert.deepEqual(await requests(_id, secondReviewer), [WAITING]);
      assert.deepEqual(await requests(_id, reviewer), []);
    });

    it("is not told when they chose themselves, or when the content is not ready", async () => {
      const { _id } = await create();
      await ok(act(_id, "submit-review", author));
      await ok(choose(_id, platformAdmin.id, platformAdmin));
      assert.deepEqual(await requests(_id, platformAdmin), []);

      const unfinished = await create({ competencies: [] });
      await ok(choose(unfinished._id, reviewer.id));
      assert.equal((await act(unfinished._id, "submit-review", author)).status, 409);
      assert.deepEqual(await requests(unfinished._id, reviewer), []);
    });
  });

  describe("the author", () => {
    it("is told when changes are requested, when it is approved and when it is live", async () => {
      const { _id } = await create();
      await ok(act(_id, "submit-review", author));
      await ok(act(_id, "reject", reviewer, { notes: ["A private note", "Another"] }));
      await ok(act(_id, "submit-review", author));
      await ok(act(_id, "approve", reviewer, approvalBody()));
      await scheduleToday(_id, reviewer);
      await ok(act(_id, "publish", otherAdmin));

      const notices = await inbox(_id);
      // Ola's sentences and the lines under them (Notifications, 217-166464)
      assert.deepEqual(
        notices.map((notice) => [notice.type, notice.title.en, notice.details?.en, notice.read]),
        [
          [
            "content_published",
            "“Honesty challenge” is live",
            "Children can now see it on the Manners planet.",
            false,
          ],
          [
            "content_approved",
            "“Honesty challenge” was approved",
            "The Review Admin approved it. See it in Approvals, under Approved.",
            false,
          ],
          [
            "content_rejected",
            "“Honesty challenge” was rejected",
            "Edit it, then resend it to review.",
            false,
          ],
        ],
      );
      for (const notice of notices) assert.match(notice.title.ar, /Honesty challenge/);
      assert.equal(notices[2].details.ar, "عدّله ثم أعد إرساله للمراجعة.");

      // The note is never kept in the inbox, and goes once the content is approved
      assert.equal(notices[2].note, undefined);
      const saved = await Notification.find({ contentId: _id }).lean();
      assert.ok(!JSON.stringify(saved).includes("A private note"));

      // Only the author
      assert.equal((await inbox(_id, otherAdmin)).length, 0);
      assert.equal((await inbox(_id, reviewer)).length, 0);
    });

    it("is not told what they did themselves", async () => {
      const { _id } = await create();
      await ok(act(_id, "publish", author));
      assert.equal((await inbox(_id)).length, 0);
    });

    it("is told about a report, without who sent it or what they wrote", async () => {
      const { _id } = await create();
      await ok(act(_id, "publish", author));
      const report = () =>
        api(`/content/${_id}/reports`, {
          method: "POST",
          token: parent.token,
          body: { reason: "other", details: "Private words" },
        });
      assert.equal((await report()).status, 201);
      // A second report by the same person is refused, so it tells nobody
      assert.equal((await report()).status, 409);

      const notices = await inbox(_id);
      assert.equal(notices.length, 1);
      assert.equal(notices[0].type, "content_reported");
      // Only the reporter's role, in Ola's line
      assert.equal(notices[0].details.en, "A parent reported a content issue.");
      assert.equal(notices[0].details.ar, "أبلغ أحد الوالدين عن مشكلة في المحتوى.");
      const saved = await Notification.findById(notices[0].id).lean();
      assert.ok(!JSON.stringify(saved).includes("Private words"));
      assert.ok(!JSON.stringify(saved).includes(parent.userId));
    });

    it("gets a short notice for a very long title", async () => {
      const { _id } = await create({ title: "ط".repeat(200) });
      await ok(act(_id, "submit-review", author));
      await ok(act(_id, "approve", reviewer, approvalBody()));
      const [notice] = await inbox(_id);
      assert.ok(notice.title.ar.length <= 200);
      assert.ok(notice.title.ar.includes("…"));
      assert.equal((await Content.findById(_id)).status, "approved");
    });
  });

  describe("the list", () => {
    it("gives the author the reviewer's first note with a rejected notice", async () => {
      const { _id } = await create();
      await ok(act(_id, "submit-review", author));
      await ok(
        act(_id, "reject", reviewer, { notes: ["The question gives the answer away.", "B"] }),
      );
      const [notice] = await inbox(_id);
      assert.equal(notice.type, "content_rejected");
      assert.equal(notice.note, "The question gives the answer away.");
    });

    it("counts all and unread notices, for Ola's All and Unread tabs", async () => {
      const { _id } = await create();
      await ok(act(_id, "submit-review", author));
      await ok(act(_id, "reject", reviewer, { notes: ["Too hard"] }));
      await ok(act(_id, "submit-review", author));
      await ok(act(_id, "approve", reviewer, approvalBody()));

      const res = await api("/notifications", { token: author.token });
      assert.equal(res.status, 200);
      const all = await Notification.countDocuments({ userId: author.id });
      assert.equal(res.json.total, all);
      assert.ok(res.json.total >= res.json.unread);
    });

    it("never shows another author's note", async () => {
      const { _id } = await create();
      await ok(act(_id, "submit-review", author));
      await ok(act(_id, "reject", reviewer, { notes: ["Only for the author"] }));
      // A notice of another user that points to this content gets no note
      await Notification.create({
        userId: otherAdmin.id,
        type: "content_rejected",
        contentId: _id,
        title: { en: "x", ar: "x" },
      });
      const notices = await inbox(_id, otherAdmin);
      assert.equal(notices.length, 1);
      assert.equal(notices[0].note, undefined);
    });
  });
});
