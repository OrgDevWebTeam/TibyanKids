// The Platform Admin's operational reports (docs/contracts/admin-reports.md)
import { it, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import ContentReport from "../../../src/features/content/models/ContentReport.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import User from "../../../src/features/accounts/models/User.js";

await startTestApp();
after(stopTestApp);
await Promise.all([ContentReport.init(), Notification.init()]);
const admin = await makeStaff("platform_admin");
const sami = await makeStaff("platform_admin");
const reviewer = await makeStaff("reviewer");
await User.updateOne({ _id: sami.id }, { name: "Sami" });
const parent = await registerParent();
const base = "/admin/reports";
const get = (path = "", who = admin) => api(base + path, { token: who.token });
const post = (path, body, who = admin) =>
  api(base + path, { method: "POST", token: who.token, body });
const submit = async (body = {}, who = parent) =>
  (
    await api("/reports", {
      method: "POST",
      token: who.token,
      body: { type: "technical", subject: "The player", description: "It stops", ...body },
    })
  ).json.report.id;
const shell = async () => (await api("/admin/shell", { token: admin.token })).json;
const HOUR = 3600000;
const ago = (hours) => new Date(Date.now() - hours * HOUR);
const past = (created, more = {}) =>
  ContentReport.collection.insertOne({
    type: "technical",
    reporterRole: "parent",
    subject: "Old",
    status: "open",
    createdAt: ago(created),
    ...more,
  });
const contentReport = (more = {}) =>
  ContentReport.collection.insertOne({
    contentId: new mongoose.Types.ObjectId(),
    reporterRole: "parent",
    reason: "incorrect",
    status: "open",
    createdAt: new Date(),
    ...more,
  });

beforeEach(async () => {
  await Promise.all([ContentReport.deleteMany({}), Notification.deleteMany({})]);
  await AuditEvent.collection.deleteMany({});
});

it("lists every report for platform admins, who only read those about content", async () => {
  for (const who of [
    reviewer,
    await makeStaff("teacher"),
    await makeStaff("content_admin"),
    parent,
  ])
    assert.equal((await get("", who)).status, 403);
  assert.equal((await api(base)).status, 401);
  const { insertedId } = await contentReport();
  const general = await submit({ type: "content" });
  const mine = await submit();
  const { json } = await get();
  assert.deepEqual(
    json.items.map((r) => [r.id, r.type, r.manageable]).sort(),
    [
      [String(insertedId), "content", false],
      [general, "content", false],
      [mine, "technical", true],
    ].sort(),
  );
  assert.deepEqual([json.metrics.current.total, json.metrics.current.new], [3, 3]);
  assert.equal((await get("?search=content")).json.total, 2);
  // The sidebar badge counts only what the platform admin handles
  const counts = await shell();
  assert.deepEqual([counts.openReports, counts.newReports], [3, 1]);
  assert.equal((await get("/" + insertedId)).json.report.reason, "incorrect");
  // Sent on to a content admin: in progress
  await ContentReport.collection.updateOne(
    { _id: insertedId },
    { $set: { forwardedAt: new Date() } },
  );
  const forwarded = (await get("?status=in_progress")).json;
  assert.deepEqual(
    [forwarded.total, forwarded.items[0].id, forwarded.metrics.current.inProgress],
    [1, String(insertedId), 1],
  );
  for (const id of [insertedId, general]) {
    assert.equal((await get("/" + id)).status, 200);
    assert.equal((await post(`/${id}/assign`, { version: 0, owner: sami.id })).status, 404);
    assert.equal((await post(`/${id}/resolve`, { version: 0, note: "x" })).status, 404);
    assert.equal((await post(`/${id}/dismiss`, { version: 0 })).status, 404);
  }
  // They are still in the review team's list
  const queue = await api("/content/reports", { token: reviewer.token });
  assert.ok(queue.json.reports.some((r) => r.id === general));
});

it("searches, filters and pages with a stable order", async () => {
  await submit({ subject: "Charged twice (a+b)", type: "other", problem: "Payment" });
  await submit({ subject: "Sound" });
  const same = new Date();
  for (let i = 0; i < 5; i++) await past(0, { createdAt: same, subject: "Same " + i });
  await past(1, { reporterRole: "teacher", subject: "Class 3A" });
  const total = async (query) => (await get("?" + query)).json.total;
  assert.equal(await total("search=" + encodeURIComponent("(A+B)")), 1);
  assert.equal(await total("search=payment"), 1);
  assert.equal(await total("search=" + encodeURIComponent("تقنية")), 7);
  assert.equal(await total("search=.*"), 0);
  assert.equal(await total("role=teacher"), 1);
  assert.equal(await total("role=teacher&status=in_progress"), 0);
  const seen = [];
  for (const page of [1, 2, 3])
    seen.push(...(await get(`?limit=3&page=${page}`)).json.items.map((r) => r.id));
  assert.equal(new Set(seen).size, 8);
  for (const bad of ["days=8", "role=child", "status=open", "page=0", "extra=1"])
    assert.equal((await get("?" + bad)).status, 400);
});

it("names the account that reported, and never its email or family", async () => {
  const id = await submit();
  const { name } = await User.findById(parent.userId).lean();
  const { items } = (await get()).json;
  const { report, owners } = (await get("/" + id)).json;
  for (const found of [items[0], report]) {
    assert.deepEqual(found.reporter, { id: parent.userId, name });
    assert.equal(found.reporterRole, "parent");
    for (const value of [parent.familyId, parent.email])
      assert.ok(!JSON.stringify(found).includes(value));
  }
  assert.ok(!JSON.stringify(items).includes("It stops"));
  assert.equal(report.description, "It stops");
  assert.deepEqual(
    report.activity.map((a) => a.kind),
    ["received"],
  );
  assert.equal(owners.length, 2);
});

it("shows a child's report as the parent's, with nothing of the child", async () => {
  const { insertedId } = await contentReport({
    reporterId: new mongoose.Types.ObjectId(parent.userId),
    reporterRole: "child",
  });
  const [found] = (await get("?role=parent")).json.items;
  const { report } = (await get("/" + insertedId)).json;
  for (const one of [found, report]) {
    assert.equal(one.reporter.id, parent.userId);
    assert.equal(one.reporterRole, "child");
    assert.ok(!Object.keys(one).some((key) => /^child/i.test(key)));
  }
  assert.equal((await get("?role=teacher")).json.total, 0);

  // The account is gone, and its report stays
  const gone = await contentReport({ reporterId: new mongoose.Types.ObjectId() });
  assert.equal((await get("/" + gone.insertedId)).json.report.reporter.name, null);
  const unlinked = await contentReport();
  assert.equal((await get("/" + unlinked.insertedId)).json.report.reporter, null);
  // The review team sees the parent's account too, and still nothing of the child
  const review = await api("/content/reports?scope=content", { token: reviewer.token });
  assert.equal(review.status, 200);
  const shown = review.json.items.find((item) => item.id === String(insertedId));
  assert.equal(shown.reporter.id, parent.userId);
  assert.equal(shown.reporterRole, "child");
  assert.ok(!Object.keys(shown).some((key) => /^child/i.test(key)));
});

it("assigns to active platform admins only, keeps the history and refuses old pages", async () => {
  const id = await submit();
  for (const owner of [reviewer.id, parent.userId, "0".repeat(24)])
    assert.equal((await post(`/${id}/assign`, { version: 0, owner })).status, 409);
  assert.equal((await post(`/${id}/assign`, { version: 0, owner: "x" })).status, 400);
  const both = await Promise.all([
    post(`/${id}/assign`, { version: 0, owner: sami.id }),
    post(`/${id}/assign`, { version: 0, owner: admin.id }, sami),
  ]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await post(`/${id}/assign`, { version: 1, owner: sami.id })).status, 200);
  const { report } = (await get("/" + id)).json;
  assert.deepEqual(
    [report.status, report.version, report.assignedTo.name],
    ["in_progress", 2, "Sami"],
  );
  assert.equal(report.activity.length, 3);
  assert.equal(await AuditEvent.countDocuments({ action: "report.assigned", targetId: id }), 2);
  const counts = await shell();
  assert.deepEqual([counts.openReports, counts.newReports], [1, 0]);
  assert.equal((await get("?status=new")).json.total, 0);
  assert.equal((await get("?status=in_progress")).json.items[0].assignedTo.name, "Sami");
});

it("gets every teacher report, names the teacher and tells them how it ended", async () => {
  const teacher = await makeStaff("teacher");
  const contentAdmin = await makeStaff("content_admin");
  await User.updateOne({ _id: teacher.id }, { name: "Mona" });
  const send = (body, who = teacher) =>
    api("/teacher/reports", { method: "POST", token: who.token, body });
  const body = { type: "harassment", subject: "Messages", description: "Insults after the lesson" };

  for (const who of [parent, reviewer, admin]) assert.equal((await send(body, who)).status, 403);
  assert.equal((await api("/teacher/reports", { method: "POST", body })).status, 401);
  // The parents' route stays theirs, and content is not among a teacher's types
  assert.equal((await api("/reports", { method: "POST", token: teacher.token, body })).status, 403);
  for (const bad of [
    { type: "content" },
    { type: "other" },
    { subject: " " },
    { description: "x".repeat(2001) },
    { senderId: admin.id },
  ])
    assert.equal((await send({ ...body, ...bad })).status, 400, JSON.stringify(bad));

  const types = ["harassment", "parent_behaviour", "child_safety", "session", "technical", "other"];
  for (const type of types) {
    const made = await send({ ...body, type, ...(type === "other" ? { problem: "Pay" } : {}) });
    // Several can be open at once
    assert.equal(made.status, 201, type);
    assert.match(made.json.report.reference, /^R-\d{4,}$/);
  }
  assert.equal((await send({ ...body, description: "x".repeat(2000) })).status, 201);
  assert.equal((await shell()).newReports, 7);
  const { items, total } = (await get("?role=teacher&limit=50")).json;
  assert.equal(total, 7);
  assert.deepEqual([...new Set(items.map((item) => item.type))].sort(), [...types].sort());
  for (const item of items) {
    assert.deepEqual(item.reporter, { id: teacher.id, name: "Mona" });
    assert.equal(item.manageable, true);
  }
  assert.equal((await get("?search=disrespectful")).json.total, 1);

  // Nobody else on the team gets them
  for (const who of [reviewer, contentAdmin])
    for (const query of ["", "?scope=content"]) {
      const seen = await api("/content/reports" + query, { token: who.token });
      assert.equal((seen.json.reports ?? seen.json.items).length, 0);
    }
  const event = await AuditEvent.findOne({ action: "report.submitted" }).lean();
  assert.ok(!JSON.stringify(event).includes(teacher.id));

  const inbox = async () =>
    (await api("/notifications", { token: teacher.token })).json.notifications;
  const [first, second] = items;
  const done = await post(`/${first.id}/resolve`, { version: 0, note: "Private finding" });
  assert.equal(done.json.notified, true);
  const [notice] = await inbox();
  assert.equal(notice.type, "report_resolved");
  assert.ok(notice.title.en.includes(first.reference));
  assert.doesNotMatch(JSON.stringify(notice), /Private/);
  await User.updateOne({ _id: teacher.id }, { status: "suspended" });
  assert.equal((await post(`/${second.id}/dismiss`, { version: 0 })).json.notified, false);
});

it("resolves once with a private note and tells the parent", async () => {
  const id = await submit();
  for (const body of [{}, { note: "" }, { note: "  " }, { note: "x".repeat(501) }])
    assert.equal((await post(`/${id}/resolve`, { version: 0, ...body })).status, 400);
  const both = await Promise.all([
    post(`/${id}/resolve`, { version: 0, note: "Private finding" }),
    post(`/${id}/dismiss`, { version: 0 }, sami),
  ]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  await ContentReport.deleteMany({});
  await Notification.deleteMany({});

  const next = await submit();
  const done = await post(`/${next}/resolve`, { version: 0, note: " Private finding " });
  assert.deepEqual([done.json.notified, done.json.report.status], [true, "resolved"]);
  const inbox = (await api("/notifications", { token: parent.token })).json.notifications;
  assert.equal(inbox.length, 1);
  assert.doesNotMatch(JSON.stringify(inbox), /Private/);
  const { json } = await get();
  // Closed ones stay in the overall list
  assert.deepEqual([json.total, json.items[0].status], [1, "resolved"]);
  assert.equal((await get("?status=active")).json.total, 0);
  assert.deepEqual([json.metrics.current.new, json.metrics.current.resolved], [0, 1]);
  assert.equal((await shell()).newReports, 0);
  const { report } = (await get("/" + next)).json;
  assert.deepEqual([report.note, report.activity.at(-1).kind], ["Private finding", "resolved"]);
  const event = await AuditEvent.findOne({ action: "report.decided", targetId: next }).lean();
  assert.deepEqual([String(event.actorId), event.meta.reason], [admin.id, "fixed"]);
  assert.doesNotMatch(JSON.stringify(event), /Private/);
  for (const path of ["assign", "dismiss", "resolve"])
    assert.equal(
      (
        await post(`/${next}/${path}`, {
          version: 1,
          ...(path === "assign" ? { owner: sami.id } : {}),
          ...(path === "resolve" ? { note: "again" } : {}),
        })
      ).status,
      409,
    );
});

it("says that nobody was told when the family is gone", async () => {
  const { insertedId } = await past(1);
  const { json } = await post(`/${insertedId}/resolve`, { version: 0, note: "Done" });
  assert.equal(json.notified, false);
  assert.equal(await Notification.countDocuments(), 0);
});

it("dismisses without deleting and without counting as resolved", async () => {
  const id = await submit();
  const { json } = await post(`/${id}/dismiss`, { version: 0 });
  assert.equal(json.report.status, "dismissed");
  assert.equal((await shell()).newReports, 0);
  const page = (await get()).json;
  assert.deepEqual([page.total, page.metrics.current.resolved], [1, 0]);
  assert.equal(page.metrics.current.medianMs, null);
  assert.equal((await get("?status=dismissed")).json.total, 1);
  const audit = await api("/admin/audit-events?action=report.decided", { token: admin.token });
  assert.equal(audit.json.items[0].meta.reason, "dismissed");
});

it("calculates the numbers of the period and of a week before", async () => {
  assert.equal((await get()).json.metrics.before, null);
  const day = 24;
  const fixed = (decided, took) =>
    past(decided + took, { status: "fixed", decidedAt: ago(decided) });
  await past(1);
  assert.equal((await get()).json.metrics.before, null);
  await past(10 * day, {
    assignedTo: new mongoose.Types.ObjectId(sami.id),
    assignments: [{ at: ago(2 * day) }],
  });
  await fixed(1, 12);
  await fixed(2, 36);
  await fixed(20, 60);
  await fixed(10 * day, 24);
  await fixed(60 * day, 1);
  await past(3 * day, { status: "dismissed", decidedAt: ago(1) });
  const { current, before } = (await get()).json.metrics;
  assert.deepEqual([current.new, current.inProgress, current.resolved], [1, 1, 4]);
  assert.deepEqual([current.total, before.total], [8, 3]);
  // The middle of 12, 24, 36 and 60 hours
  assert.equal(Math.round(current.medianMs / HOUR), 30);
  // A week ago the assigned report was still new, and only one was resolved in the 30 days before
  assert.deepEqual([before.new, before.inProgress, before.resolved], [1, 0, 1]);
  assert.equal(Math.round(before.medianMs / HOUR), 24);
  const week = (await get("?days=7")).json.metrics;
  assert.deepEqual([week.current.new, week.current.resolved], [1, 3]);
  assert.equal(Math.round(week.current.medianMs / HOUR), 36);
  const dashboard = await api("/admin/dashboard?view=overview", { token: admin.token });
  assert.equal(dashboard.json.reports.now, current.new + current.inProgress);
});
