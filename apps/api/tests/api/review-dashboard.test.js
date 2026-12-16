import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { api, startTestApp, stopTestApp, makeStaff, registerParent } from "../helpers/api.js";
import Content from "../../src/Models/Content.js";
import Competency from "../../src/Models/Competency.js";
import ContentReport from "../../src/Models/ContentReport.js";
import Notification from "../../src/Models/Notification.js";
import AuditEvent from "../../src/Models/AuditEvent.js";

const oid = () => new mongoose.Types.ObjectId();
const dashboard = "/content/review-dashboard";
describe("Review Admin", () => {
  let reviewer, other, author, admin, parent;
  before(async () => {
    await startTestApp();
    reviewer = await makeStaff("reviewer");
    other = await makeStaff("reviewer");
    author = await makeStaff("content_admin");
    admin = await makeStaff("platform_admin");
    parent = await registerParent();
  });
  after(stopTestApp);
  const request = (path, who = reviewer, method = "GET", body) =>
    api(path, { token: who.token, method, body });
  it("keeps reviewer and platform permissions separate", async () => {
    assert.equal((await api(dashboard)).status, 401);
    for (const account of [parent, author, admin, await makeStaff("teacher")])
      assert.equal((await request(dashboard, account)).status, 403);
    for (const path of ["/admin/dashboard", "/admin/observations", "/admin/audit-events"])
      assert.equal((await request(path)).status, 403);
    assert.equal((await request("/content/" + oid() + "/publish", reviewer, "PATCH")).status, 403);
    const { json } = await request(dashboard);
    for (const key of ["review", "publish", "reported"])
      assert.deepEqual(json[key], { total: 0, items: [] });
  });
  it("uses submission events, real approval checks and anonymous recent reports", async () => {
    const now = new Date(),
      old = new Date(Date.now() - 48 * 3600000);
    const competency = await Competency.create({
      name: { ar: "test", en: "test" },
      domain: "character",
      code: "TEST",
    });
    const item = async (status, fields = {}) => {
      const _id = oid();
      await Content.collection.insertOne({
        _id,
        status,
        title: "Lesson",
        type: "lesson",
        domain: "character",
        reviewRequired: true,
        createdBy: new mongoose.Types.ObjectId(author.id),
        competencies: [competency._id],
        createdAt: old,
        ...fields,
      });
      return _id;
    };
    const first = await item("in_review");
    const submit = async (targetId, createdAt) =>
      AuditEvent.collection.insertOne({
        targetId,
        action: "content.submitted",
        targetType: "Content",
        createdAt,
        result: "success",
      });
    await submit(first, now);
    await submit(first, now);
    await submit(await item("in_review"), old);
    await submit(await item("rejected"), now);
    const approval = { approvedAt: now, reviewedBy: new mongoose.Types.ObjectId(reviewer.id) };
    const good = await item("approved", approval);
    await item("approved", { ...approval, approvedAt: old });
    await item("approved", { ...approval, competencies: [] });
    await item("approved", { ...approval, competencies: [oid()] });
    await item("approved", { ...approval, reviewedBy: null });
    await item("approved", { ...approval, createdBy: approval.reviewedBy });
    for (let i = 0; i < 8; i++)
      await ContentReport.collection.insertOne({
        createdAt: i === 7 ? old : now,
        reference: "R-" + i,
        reporterId: oid(),
        description: "private",
        subject: "private",
        status: i ? "open" : "fixed",
      });
    const response = await request(dashboard);
    assert.equal(response.status, 200);
    const { review, publish, reported } = response.json;
    assert.equal(review.total, 1);
    assert.equal(review.items[0].id, String(first));
    assert.equal(publish.total, 1);
    assert.equal(publish.items[0].id, String(good));
    assert.equal(reported.total, 7);
    assert.equal(reported.items.length, 5);
    assert.doesNotMatch(JSON.stringify(response.json), /private|reporterId|familyId|reviewedBy/);
    await Competency.updateOne({ _id: competency._id }, { $set: { active: false } });
    assert.equal((await request(dashboard)).json.publish.total, 0);
  });
  it("filters before pagination and marks only the signed-in recipient's inbox through the requested boundary", async () => {
    const notify = (who) =>
      Notification.create({
        userId: who.id,
        contentId: oid(),
        type: "content_review_requested",
        title: { en: "Review", ar: "test" },
      });
    const foreign = await notify(other);
    const first = await notify(reviewer);
    const second = await notify(reviewer);
    const newest = await notify(reviewer);
    assert.equal((await request("/notifications?read=maybe")).status, 400);
    assert.equal(
      (await request("/notifications/" + foreign.id + "/read", reviewer, "PATCH")).status,
      404,
    );
    assert.equal(
      (await request("/notifications/" + first.id + "/read", reviewer, "PATCH")).status,
      200,
    );
    const read = (await request("/notifications?read=true")).json;
    assert.deepEqual(
      read.notifications.map((n) => n.id),
      [first.id],
    );
    assert.equal(read.unread, 2);
    const filtered = (await request("/notifications?read=false&before=" + newest.id)).json;
    assert.deepEqual(
      filtered.notifications.map((n) => n.id),
      [second.id],
    );
    const all = await request("/notifications/read", reviewer, "PATCH", {
      lastNotificationId: second.id,
    });
    assert.equal(all.json.unread, 1);
    assert.equal((await request("/notifications", other)).json.unread, 1);
    assert.equal((await request("/notifications?read=false")).json.notifications[0].id, newest.id);
  });
});
