// Reporting content that is wrong or not suitable (SEC-013)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../helpers/api.js";
import AuditEvent from "../../src/Models/AuditEvent.js";
import Content from "../../src/Models/Content.js";
import ContentReport from "../../src/Models/ContentReport.js";

describe("content reports (SEC-013)", () => {
  let parent;
  let teacher;
  let reviewer;

  before(async () => {
    await startTestApp();
    await ContentReport.init();
    parent = await registerParent();
    teacher = await makeStaff("teacher");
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
  });
});
