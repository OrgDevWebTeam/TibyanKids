import { dayOf, addDays } from "../../src/summaries/days.js";
import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { api, startTestApp, stopTestApp, makeStaff, registerParent } from "../helpers/api.js";
import config from "../../src/config/env.js";
import ParentObservation from "../../src/Models/ParentObservation.js";
import TaskAssignment from "../../src/Models/TaskAssignment.js";
import { publicationBlock } from "../../src/content/publication.js";
import { startOfDay } from "../../src/summaries/days.js";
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
    assert.equal((await request("/content/" + oid() + "/publish", parent, "PATCH")).status, 403);
    const { json } = await request(dashboard);
    for (const key of ["review", "publish", "reported"])
      assert.deepEqual(json[key], { total: 0, items: [] });
  });
  it("allows reviewer edits without creation and protects mapping rules", async () => {
    const c = await Competency.create({
      domain: "faith",
      code: "MAP",
      name: { en: "Names", ar: "أسماء" },
    });
    const path = "/curriculum/competencies/" + c.id;
    assert.equal((await request("/curriculum/competencies", reviewer, "POST", {})).status, 403);
    assert.equal((await request("/content", reviewer, "POST", {})).status, 403);
    assert.equal((await request(path, parent, "PATCH", { levels: [1] })).status, 403);
    assert.equal((await request(path, reviewer, "PATCH", { levels: [1, 1] })).status, 400);
    assert.equal(
      (await request(path, reviewer, "PATCH", { levels: [2], ageBands: ["6-8"] })).status,
      200,
    );
    for (const active of [false, true])
      assert.equal((await request(path + "/status", reviewer, "PATCH", { active })).status, 200);
    const fields = {
      title: "Lesson",
      domain: "faith",
      level: 1,
      ageBand: "6-8",
      estimatedMinutes: 5,
      type: "lesson",
      competencies: [c.id],
    };
    assert.equal((await request("/content", author, "POST", fields)).status, 400);
    const created = await request("/content", author, "POST", { ...fields, level: 2 });
    assert.equal(created.status, 201);
    assert.equal((await request(path, reviewer, "PATCH", { levels: [1] })).status, 409);
    assert.equal((await request("/content/taxonomy", author)).status, 200);
    assert.equal((await request("/content/taxonomy", parent)).status, 403);
  });
  it("requires midnight for all publishers and records one successful publication", async () => {
    const comp = await Competency.create({
      domain: "character",
      code: "DATE",
      name: { ar: "خير", en: "Kind" },
    });
    const item = await Content.create({
      title: "Timed",
      type: "activity",
      domain: "character",
      ageBand: "6-8",
      level: 1,
      estimatedMinutes: 5,
      competencies: [comp._id],
      status: "approved",
      createdBy: author.id,
      reviewedBy: reviewer.id,
      approvedAt: new Date(),
    });
    const path = "/content/" + item.id;
    const schedule = (publishDate, user = reviewer) =>
      request(path + "/publication-date", user, "PATCH", { publishDate });
    const publish = (user) => request(path + "/publish", user, "PATCH");
    const today = dayOf(new Date(), config.familyTimeZone);
    assert.equal((await request("/content/publication-queue", author)).status, 403);
    assert.equal((await publish(author)).status, 409);
    assert.equal((await schedule(today, author)).status, 403);
    assert.equal((await schedule("2026-02-30")).status, 400);
    const tomorrow = addDays(today, 1);
    assert.equal((await schedule(tomorrow)).status, 200);
    const midnight = startOfDay(tomorrow, config.familyTimeZone);
    item.publishDate = tomorrow;
    const map = new Map([[comp.id, comp]]);
    assert.equal(publicationBlock(item, map, new Date(midnight.getTime() - 1)), "future");
    assert.equal(publicationBlock(item, map, midnight), null);
    for (const actor of [reviewer, author, admin]) assert.equal((await publish(actor)).status, 409);
    assert.equal((await schedule(today)).status, 200);
    assert.equal(
      (await request("/content/publication-queue")).json.items.find((i) => i.id === item.id).state,
      "ready",
    );
    for (const endpoint of [dashboard, "/content/publication-queue"]) {
      const { refreshAfterMs } = (await request(endpoint)).json;
      assert.ok(
        Number.isFinite(refreshAfterMs) &&
          refreshAfterMs >= 0 &&
          refreshAfterMs <= midnight.getTime() - Date.now() + 5000,
      );
    }
    assert.equal((await Content.findById(item._id)).status, "approved");
    const responses = await Promise.all([publish(reviewer), publish(other)]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      await AuditEvent.countDocuments({
        targetId: item._id,
        action: "content.published",
        result: "success",
      }),
      1,
    );
    assert.equal(
      (
        await request("/curriculum/competencies/" + comp.id + "/status", reviewer, "PATCH", {
          active: false,
        })
      ).status,
      409,
    );
  });
  it("aggregates only parent answers, even without completion flags", async () => {
    const path = "/content/mission-statistics";
    for (const actor of [parent, author, admin])
      assert.equal((await request(path, actor)).status, 403);
    assert.equal((await request(path + "?from=2026-02-01&to=2026-01-01")).status, 400);
    const taskId = oid(),
      familyId = oid(),
      childId = oid(),
      comp = oid();
    await Content.collection.insertOne({
      _id: taskId,
      type: "task",
      status: "published",
      title: "Care",
      domain: "character",
      level: "intermediate", // the query still sends 3, read by name
      competencies: [comp],
    });
    for (const status of ["independent", "reminder", "reminder", "not_observed", null]) {
      const assignmentId = oid();
      await TaskAssignment.collection.insertOne({
        _id: assignmentId,
        taskId,
        familyId,
        childId,
        childDoneAt: status ? null : new Date(),
      });
      if (status)
        await ParentObservation.collection.insertOne({
          assignmentId,
          familyId,
          childId,
          status,
          note: "secret note",
          createdAt: new Date(),
        });
    }
    const date = dayOf(new Date(), config.familyTimeZone);
    const r = await request(
      path +
        "?q=care&sort=reminder&domain=character&level=3&competency=" +
        comp +
        "&from=" +
        date +
        "&to=" +
        date,
    );
    assert.equal(r.status, 200);
    assert.equal(r.json.items[0].total, 4);
    assert.deepEqual(r.json.items[0].outcomes.reminder, { count: 2, percent: 50 });
    for (const key of [String(familyId), String(childId), "secret note"])
      assert.ok(!JSON.stringify(r.json).includes(key));
    assert.equal((await request(path + "?q=" + taskId + "&level=4")).json.items.length, 0);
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
    const publishDate = dayOf(now, config.familyTimeZone);
    const approval = {
      publishDate,
      approvedAt: now,
      reviewedBy: new mongoose.Types.ObjectId(reviewer.id),
    };
    const good = await item("approved", approval);
    await item("approved", { ...approval, publishDate: addDays(publishDate, 1), approvedAt: old });
    await item("approved", { ...approval, competencies: [] });
    await item("approved", { ...approval, competencies: [oid()] });
    await item("approved", { ...approval, reviewedBy: null });
    await item("approved", { ...approval, createdBy: approval.reviewedBy });
    for (let i = 0; i < 8; i++)
      await ContentReport.collection.insertOne({
        createdAt: i === 7 ? old : now,
        type: "content",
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
