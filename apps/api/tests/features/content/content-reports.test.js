// Reporting content that is wrong or not suitable (SEC-013)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import Content from "../../../src/features/content/models/Content.js";
import ContentReport from "../../../src/features/content/models/ContentReport.js";

describe("content reports (SEC-013)", () => {
  let parent;
  let teacher;
  let reviewer, platform;

  before(async () => {
    await startTestApp();
    await ContentReport.init();
    await Notification.init();
    parent = await registerParent();
    teacher = await makeStaff("teacher");
    platform = await makeStaff("platform_admin");
    reviewer = await makeStaff("reviewer");
  });
  after(stopTestApp);
  beforeEach(() => ContentReport.deleteMany({}));

  const makeContent = async (status = "published") => {
    const _id = new mongoose.Types.ObjectId();
    await Content.collection.insertOne({ _id, title: "A story", type: "story", status });
    return String(_id);
  };
  const report = (id, body, who = parent) =>
    api(`/content/${id}/reports`, { method: "POST", token: who.token, body });
  const list = (query = "", who = reviewer) =>
    api(`/content/reports${query}`, { token: who.token });
  const decide = (id, body, who = reviewer) =>
    api(`/content/reports/${id}`, { method: "PATCH", token: who.token, body });

  const issue = {
    type: "technical",
    subject: "The player",
    description: "The lesson does not start",
  };
  const submit = (body = issue, who = parent) =>
    api("/reports", { method: "POST", token: who.token, body });
  const inbox = async (who) =>
    (await api("/notifications", { token: who.token })).json.notifications;

  it("allows legacy reports without references but rejects duplicate report numbers", async () => {
    for (const fields of [{}, {}, { reference: null }, { reference: null }]) {
      await ContentReport.create({
        contentId: new mongoose.Types.ObjectId(),
        reporterId: parent.userId,
        reporterRole: "parent",
        reason: "incorrect",
        ...fields,
      });
    }
    const made = (await submit()).json.report;
    const copy = await ContentReport.findById(made.id).select("+familyId").lean();
    await assert.rejects(
      ContentReport.collection.insertOne({ ...copy, _id: new mongoose.Types.ObjectId() }),
      { code: 11000 },
    );
    assert.equal((await list("", platform)).json.reports.length, 5);
  });

  it("gives concurrent submissions their own references without the content duplicate limit", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => submit()));
    const references = new Set();
    for (const res of results) {
      assert.equal(res.status, 201);
      const { id, reference } = res.json.report;
      assert.match(id, /^[a-f0-9]{24}$/);
      assert.match(reference, /^R-\d{4,}$/);
      assert.deepEqual(res.json, { report: { id, reference, status: "open" } });
      references.add(reference);
    }
    assert.equal(references.size, results.length);
    assert.equal((await list("", platform)).json.reports.length, results.length);
  });

  it("requires a parent, a valid type and nonblank text within the form limits", async () => {
    assert.equal((await submit(issue, {})).status, 401);
    for (const who of [
      teacher,
      reviewer,
      await makeStaff("platform_admin"),
      await makeStaff("content_admin"),
    ]) {
      assert.equal((await submit(issue, who)).status, 403);
    }
    for (const fields of [
      { type: undefined },
      { type: "incorrect" },
      { type: { $ne: "other" } },
      { type: "other" },
      { type: "other", problem: "  " },
      { type: "other", problem: "a".repeat(101) },
      { subject: undefined },
      { subject: "  " },
      { subject: "a".repeat(121) },
      { description: undefined },
      { description: "  " },
      { description: "a".repeat(501) },
      { reporterId: teacher.id },
      { reference: "R-1234" },
      { status: "fixed" },
      { contentId: await makeContent() },
    ]) {
      assert.equal((await submit({ ...issue, ...fields })).status, 400, JSON.stringify(fields));
    }
    assert.equal(await ContentReport.countDocuments(), 0);
    assert.equal(
      (
        await submit({
          type: "other",
          problem: "a".repeat(100),
          subject: "a".repeat(120),
          description: "a".repeat(500),
        })
      ).status,
      201,
    );
    assert.equal((await submit({ ...issue, type: "content" })).status, 201);
  });

  it("mixes reports in the existing queue, keeps the content filter and exposes only the role", async () => {
    const id = await makeContent();
    await report(id, { reason: "incorrect" });
    const made = (await submit({ ...issue, type: "other", problem: "  Playback  " })).json.report;
    assert.equal((await list()).json.reports.length, 1);
    assert.equal((await decide(made.id, { status: "dismissed" })).status, 404);
    const rows = (await list("", platform)).json.reports;
    assert.equal(rows.length, 2);
    const row = rows.find((r) => r.id === made.id);
    assert.deepEqual(row, {
      ...made,
      ...issue,
      type: "other",
      problem: "Playback",
      reporterRole: "parent",
      decidedAt: null,
      decisionNote: "",
      createdAt: row.createdAt,
    });
    const filtered = (await list("?contentId=" + id)).json.reports;
    assert.deepEqual(
      filtered.map((r) => r.contentId),
      [id],
    );
    const event = await AuditEvent.findOne({
      targetId: made.id,
      action: "report.submitted",
    }).lean();
    assert.equal(event.actorRole, "parent");
    assert.equal(event.actorId, undefined);
    assert.ok(!JSON.stringify(event).includes(issue.description));
    assert.equal((await decide(made.id, { status: "fixed" }, parent)).status, 403);
  });

  it("decides once and sends one private bilingual notice to the submitting parent only", async () => {
    const owner = await registerParent();
    const other = await registerParent();
    const made = (await submit(issue, owner)).json.report;
    assert.equal((await inbox(owner)).length, 0);
    const close = () => decide(made.id, { status: "fixed", note: "Internal review" }, platform);
    const results = await Promise.all([close(), close()]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const closed = results.find((r) => r.status === 200).json.report;
    assert.equal(closed.reference, made.reference);
    assert.equal(closed.status, "fixed");
    for (const value of [owner.userId, owner.email, owner.familyId]) {
      assert.ok(!JSON.stringify(closed).includes(value));
    }
    assert.equal((await close()).status, 409);
    assert.equal(
      await AuditEvent.countDocuments({ action: "report.decided", targetId: made.id }),
      1,
    );
    const notices = await inbox(owner);
    assert.equal(notices.length, 1);
    assert.equal(notices[0].type, "report_resolved");
    assert.ok(!(await inbox(reviewer)).some((n) => n.id === notices[0].id));
    for (const key of ["familyId", "userId", "reporterId", "reminderKey", "email", "name"]) {
      assert.ok(!(key in notices[0]));
      assert.ok(!(key in closed));
    }
    for (const title of [notices[0].title.en, notices[0].title.ar])
      assert.ok(title.includes(made.reference));
    assert.ok(!JSON.stringify(notices).includes("Internal review"));
    assert.ok(!JSON.stringify(notices).includes(issue.description));
    assert.deepEqual(await inbox(other), []);
    const next = (await submit(issue, owner)).json.report;
    assert.equal(
      (await decide(next.id, { status: "dismissed", note: "Not a fault" }, platform)).status,
      200,
    );
    assert.match((await inbox(owner))[0].title.en, /dismissed/);
  });

  it("does not close a report about the app without a note", async () => {
    const owner = await registerParent();
    for (const type of ["technical", "other"]) {
      const body = type === "other" ? { ...issue, type, problem: "Payment" } : issue;
      const { id } = (await submit(body, owner)).json.report;
      for (const status of ["fixed", "dismissed"])
        for (const note of [undefined, "", "   "]) {
          const refused = await decide(id, { status, note }, platform);
          assert.deepEqual([refused.status, refused.json.error], [400, "note_required"]);
        }
      // The review team does not find it at all
      assert.equal((await decide(id, { status: "fixed", note: "x" })).status, 404);
      assert.equal((await decide(id, { status: "fixed" })).status, 404);
      assert.equal((await ContentReport.findById(id)).status, "open");
      assert.equal((await inbox(owner)).length, 0);
      assert.equal(await AuditEvent.countDocuments({ action: "report.decided", targetId: id }), 0);
      assert.equal(
        (await decide(id, { status: "fixed", note: "Restarted" }, platform)).status,
        200,
      );
      // Closed already, whatever is missing
      assert.equal((await decide(id, { status: "fixed" }, platform)).status, 409);
      await Notification.deleteMany({ userId: owner.userId });
    }
  });

  it("still closes reports about content without a note", async () => {
    const linked = (await report(await makeContent(), { reason: "incorrect" })).json.report;
    const general = (await submit({ ...issue, type: "content" })).json.report;
    assert.equal((await decide(linked.id, { status: "fixed" })).status, 200);
    assert.equal((await decide(general.id, { status: "dismissed" })).status, 200);
  });

  it("a parent and a teacher report content, and the team sees what is wrong, not who", async () => {
    const id = await makeContent();
    const details = "The second picture does not suit children.";
    const first = await report(id, { reason: "inappropriate", details });
    assert.equal(first.status, 201);
    assert.equal(first.json.report.status, "open");
    assert.equal((await report(id, { reason: "incorrect" }, teacher)).status, 201);

    const { status, json } = await list();
    assert.equal(status, 200);
    assert.deepEqual(
      json.reports.map((r) => [r.reporterRole, r.reason, r.details, r.contentTitle]),
      [
        ["teacher", "incorrect", "", "A story"],
        ["parent", "inappropriate", details, "A story"],
      ],
    );
    assert.ok(!JSON.stringify(json).includes(parent.userId));
    assert.equal(await AuditEvent.countDocuments({ action: "content.reported", targetId: id }), 2);
  });

  it("takes one open report per person, and another after it is closed", async () => {
    const id = await makeContent();
    const results = await Promise.all([
      report(id, { reason: "incorrect" }),
      report(id, { reason: "incorrect" }),
    ]);
    assert.deepEqual(results.map((res) => res.status).sort(), [201, 409]);
    const [open] = (await list()).json.reports;
    assert.equal((await decide(open.id, { status: "dismissed" })).status, 200);
    assert.equal((await report(id, { reason: "incorrect" })).status, 201);
  });

  it("is closed once, with who and why in the audit log", async () => {
    const id = await makeContent();
    const made = (await report(id, { reason: "incorrect" })).json.report;
    const res = await decide(made.id, { status: "fixed", note: "New version published" });
    assert.equal(res.status, 200);
    assert.equal(res.json.report.status, "fixed");
    assert.equal(res.json.report.decisionNote, "New version published");
    assert.equal((await decide(made.id, { status: "dismissed" })).status, 409);
    assert.equal((await list()).json.reports.length, 0);
    assert.equal((await list("?status=fixed")).json.reports.length, 1);

    const event = await AuditEvent.findOne({ action: "content.report_decided", targetId: id });
    assert.equal(String(event.actorId), reviewer.id);
    assert.equal(event.meta.reason, "fixed");
  });

  it("hides drafts from families, and lets them report what was archived since", async () => {
    const draft = await makeContent("draft");
    assert.equal((await report(draft, { reason: "incorrect" })).status, 404);
    assert.equal((await report(draft, { reason: "incorrect" }, reviewer)).status, 201);
    assert.equal((await report(await makeContent("archived"), { reason: "other" })).status, 400);
    const archived = await makeContent("archived");
    assert.equal((await report(archived, { reason: "incorrect" })).status, 201);
    assert.equal(
      (await report(new mongoose.Types.ObjectId(), { reason: "incorrect" })).status,
      404,
    );
    assert.equal((await report("not-an-id", { reason: "incorrect" })).status, 404);
  });

  it("refuses bad input", async () => {
    const id = await makeContent();
    for (const body of [
      {},
      { reason: "boring" },
      { reason: "other" },
      { reason: "other", details: "  " },
      { reason: "incorrect", details: "x".repeat(501) },
      { reason: { $ne: "" } },
      { reason: "incorrect", status: "fixed" },
    ]) {
      assert.equal((await report(id, body)).status, 400, JSON.stringify(body));
    }
    for (const query of ["?status=all", "?before=x", "?contentId[$ne]=x", "?who=me"]) {
      assert.equal((await list(query)).status, 400, query);
    }
  });

  it("gives long lists in pages", async () => {
    const contentId = new mongoose.Types.ObjectId(await makeContent());
    await ContentReport.insertMany(
      Array.from({ length: 25 }, () => ({
        contentId,
        reporterId: new mongoose.Types.ObjectId(),
        reporterRole: "parent",
        reason: "incorrect",
      })),
    );
    const first = (await list()).json;
    const second = (await list(`?before=${first.next}`)).json;
    assert.deepEqual([first.reports.length, second.reports.length, second.next], [20, 5, null]);
    assert.equal(new Set([...first.reports, ...second.reports].map((r) => r.id)).size, 25);
  });

  it("only the content team reads and closes reports", async () => {
    const made = (await report(await makeContent(), { reason: "incorrect" })).json.report;
    for (const who of [parent, teacher]) {
      assert.equal((await list("", who)).status, 403);
      assert.equal((await decide(made.id, { status: "fixed" }, who)).status, 403);
    }
    assert.equal((await api("/content/reports")).status, 401);
    assert.equal((await decide("not-an-id", { status: "fixed" })).status, 404);
  });

  it("keeps the report without the parent when the family is deleted", async () => {
    const leaving = await registerParent();
    const id = await makeContent();
    const general = (await submit({ ...issue, type: "other", problem: "Private issue" }, leaving))
      .json.report;
    const exported = await api("/families/me/export", { token: leaving.token });
    assert.equal(exported.json.contentReports[0].reference, general.reference);
    assert.equal(exported.json.contentReports[0].description, issue.description);
    await report(id, { reason: "other", details: "Something my child told me" }, leaving);
    const gone = await api("/families/me", {
      method: "DELETE",
      token: leaving.token,
      body: { password: "Password123!" },
    });
    assert.equal(gone.status, 200);
    const [kept] = await ContentReport.find({ contentId: id }).lean();
    assert.equal(kept.reporterId, undefined);
    assert.equal(kept.details, "");
    assert.equal(kept.reason, "other");
    const anonymous = await ContentReport.findById(general.id).select("+familyId").lean();
    for (const key of ["familyId", "problem", "description", "subject"])
      assert.equal(anonymous[key], undefined);
    assert.equal(
      (await decide(general.id, { status: "fixed", note: "Restarted" }, platform)).status,
      200,
    );
    assert.equal(await Notification.countDocuments({ userId: leaving.userId }), 0);
  });
});
