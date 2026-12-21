import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { api, makeStaff, startTestApp, stopTestApp, registerParent } from "../helpers/api.js";
import { approvalBody } from "../helpers/schedule.js";
import Competency from "../../src/Models/Competency.js";
import AuditEvent from "../../src/Models/AuditEvent.js";
import Notification from "../../src/Models/Notification.js";
import { addDays } from "../../src/summaries/days.js";

describe("Review moderation", () => {
  let reviewer, other, author, admin, parent, comp;
  before(async () => {
    await startTestApp();
    reviewer = await makeStaff("reviewer");
    other = await makeStaff("reviewer");
    admin = await makeStaff("platform_admin");
    author = await makeStaff("content_admin");
    parent = await registerParent();
    comp = await Competency.create({
      name: { ar: "خير", en: "Kindness" },
      code: "KIND",
      domain: "character",
    });
  });
  after(stopTestApp);
  const call = (path, user = reviewer, body, method = body ? "PATCH" : "GET") =>
    api("/content" + path, { token: user.token, method, body });
  async function submit(title) {
    const created = await call(
      "",
      author,
      {
        title,
        type: "lesson",
        domain: "character",
        ageBand: "6-8",
        level: 1,
        estimatedMinutes: 3,
        competencies: [comp.id],
      },
      "POST",
    );
    const id = created.json.content._id;
    assert.equal((await call("/" + id + "/submit-review", author, {})).status, 200);
    return "/" + id;
  }
  it("scopes reports, protects identity and serializes moderation", async () => {
    const p = await submit("Story to check");
    await call(p + "/approve", reviewer, approvalBody());
    assert.equal((await call(p + "/publish", reviewer, {})).status, 200);
    const teacher = await makeStaff("teacher");
    const report = async (who) =>
      (
        await call(
          p + "/reports",
          who,
          { reason: "incorrect", details: "Please check the example" },
          "POST",
        )
      ).json.report;
    const a = await report(parent),
      b = await report(teacher);
    const path = "/reports?scope=content&contentId=" + p.slice(1);
    assert.equal((await call(path, parent)).status, 403);
    const rows = (await call(path + "&limit=1&q=Story")).json;
    assert.equal(rows.total, 2);
    assert.equal(rows.items[0].id, b.id);
    assert.equal((await call(path + "&limit=1&page=2")).json.items[0].id, a.id);
    assert.equal((await call(path + "&reporterRole=teacher")).json.total, 1);
    const safe = (await call(path + "&q=" + a.id)).json;
    assert.equal(safe.total, 1);
    // The Review admin sees who reported (name and account id), never their email or family
    assert.equal(safe.items[0].reporter.id, parent.userId);
    assert.match(safe.items[0].reference, /^R-\d{4}$/);
    for (const v of [parent.email, "reporterId", "familyId", "decidedBy"])
      assert.ok(!JSON.stringify(safe).includes(v));
    const d = approvalBody().publishDate;
    assert.equal((await call(path + "&from=" + d + "&to=" + d)).json.total, 2);
    assert.equal((await call(path + "&from=" + addDays(d, 1) + "&to=" + d)).status, 400);
    const act = (id, body, user = reviewer) => call("/reports/" + id, user, body);
    assert.equal((await act(a.id, { action: "forward" }, author)).status, 403);
    assert.equal((await act(a.id, { action: "unpublish" }, parent)).status, 403);
    assert.equal((await call("/review-dashboard")).json.badges.reported, 2);
    const send = () => act(a.id, { action: "forward" });
    const results = await Promise.all([send(), send()]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal((await call(path + "&status=in_review")).json.total, 1);
    const notices = await Notification.find({
      userId: author.id,
      contentId: p.slice(1),
      type: "content_reported",
    }).lean();
    const forwarded = notices.filter((n) => n.title.en.startsWith("Report forwarded"));
    assert.equal(forwarded.length, 1);
    // The Content Admin gets the title and the description of the report
    assert.equal(forwarded[0].details.en, "Please check the example");
    assert.equal((await act(a.id, { status: "dismissed" })).status, 200);
    assert.equal((await act(a.id, { status: "dismissed" })).status, 409);
    assert.equal((await call("/review-dashboard")).json.badges.reported, 1);
    assert.equal((await call(p, parent)).status, 200);
    const withdraw = () => act(b.id, { action: "unpublish" });
    assert.deepEqual(
      (await Promise.all([withdraw(), withdraw()])).map((r) => r.status).sort(),
      [200, 409],
    );
    assert.equal((await call(p, parent)).status, 404);
    assert.equal(
      (await call(path + "&status=open")).json.items[0].unpublishedAt !== undefined,
      true,
    );
    assert.equal((await call(p)).json.content.status, "archived");
    assert.equal(
      await AuditEvent.countDocuments({ targetId: p.slice(1), action: "content.archived" }),
      1,
    );
  });
  it("corrects a withdrawn version and reuses the approval date in Publish", async () => {
    const old = await submit("Withdrawn lesson");
    await call(old + "/approve", reviewer, approvalBody());
    assert.equal((await call(old + "/publish", reviewer, {})).status, 200);
    const report = await call(old + "/reports", parent, { reason: "incorrect" }, "POST");
    const path = "/reports/" + report.json.report.id;
    assert.equal((await call(path, reviewer, { action: "unpublish" })).status, 200);
    assert.equal((await call(path, reviewer, { status: "dismissed" })).status, 200);
    const create = (user) => call(old + "/new-version", user, {}, "POST");
    assert.equal((await create(reviewer)).status, 403);
    const draft = await create(author);
    assert.equal(draft.status, 201);
    const item = draft.json.content;
    assert.equal(item.previousVersion, old.slice(1));
    assert.equal(item.version, 2);
    assert.equal(item.publishDate, undefined);
    assert.equal(item.approvedAt, undefined);
    assert.equal((await create(author)).status, 409);
    const next = "/" + item._id;
    assert.equal(
      (await call(next, author, { title: "Corrected lesson", reviewRequired: false })).status,
      200,
    );
    assert.equal((await call(next + "/publish", author, {})).status, 409);
    assert.equal((await call(next + "/submit-review", author, {})).status, 200);
    const today = approvalBody(),
      tomorrow = addDays(today.publishDate, 1);
    assert.equal((await call(next + "/approve", reviewer, { publishDate: tomorrow })).status, 200);
    const queue = async () =>
      (await call("/publication-queue")).json.items.find((i) => i.id === item._id);
    assert.equal((await queue()).publishDate, tomorrow);
    assert.equal((await queue()).block, "future");
    assert.equal((await call(next + "/publish", reviewer, {})).status, 409);
    assert.equal((await call(next + "/publication-date", reviewer, today)).status, 200);
    assert.equal((await queue()).state, "ready");
    assert.equal((await call(next, parent)).status, 404);
    assert.equal((await call(next + "/publish", reviewer, {})).status, 200);
    assert.equal((await call(next, parent)).json.content.title, "Corrected lesson");
    assert.equal((await call(old, parent)).status, 404);
    assert.equal((await call(old)).json.content.status, "archived");
    assert.equal((await create(author)).status, 409);
  });
  it("filters and pages actual submissions and limits assignment to admins", async () => {
    const a = await submit("First"),
      b = await submit("Second");
    const path = "?queue=true&limit=1&ageBand=6-8";
    assert.equal((await call(path, parent)).status, 403);
    const result = (await call(path)).json;
    assert.equal(result.items[0].title, "First");
    assert.equal(result.total, 2);
    assert.equal((await call(path + "&page=2")).json.items[0].title, "Second");
    assert.equal((await call(path + "&sort=newest")).json.items[0].title, "Second");
    assert.equal((await call(path + "&q=" + b.slice(1))).json.total, 1);
    assert.equal(
      (await call(path + "&q=" + encodeURIComponent(result.items[0].submitter))).json.total,
      2,
    );
    assert.equal((await call(a + "/reviewer", reviewer, { reviewerId: other.id })).status, 403);
    assert.equal((await call(a + "/reviewer", admin, { reviewerId: other.id })).status, 200);
    assert.ok(await Notification.exists({ userId: other.id, type: "content_review_requested" }));
    assert.equal((await call(a + "/reject", reviewer, { notes: ["  "] })).status, 400);
    assert.equal((await call(a + "/reject", reviewer, { notes: ["Clarify"] })).status, 200);
  });
  it("validates date, communicates privately, undoes only unpublished approvals", async () => {
    const p = await submit("New");
    for (const body of [
      {},
      { publishDate: "2026-02-30" },
      { publishDate: addDays(approvalBody().publishDate, -1) },
    ])
      assert.equal((await call(p + "/approve", reviewer, body)).status, 400);
    assert.equal((await call(p + "/review-comments", parent, { note: "no" }, "POST")).status, 403);
    assert.equal(
      (await call(p + "/review-comments", reviewer, { note: "draft feedback" }, "POST")).status,
      200,
    );
    assert.ok(await Notification.exists({ userId: author.id, type: "content_review_comment" }));
    const tomorrow = {
      publishDate: addDays(approvalBody().publishDate, 1),
      note: "approval feedback",
    };
    assert.equal((await call(p + "/approve", reviewer, tomorrow)).status, 200);
    assert.equal((await call(p, author)).json.content.reviewComments.length, 2);
    assert.equal((await call(p + "/publish", reviewer, {})).status, 409);
    assert.equal((await call(p + "/undo-approval", other, {})).status, 403);
    assert.equal((await call(p + "/undo-approval", reviewer, {})).status, 200);
    assert.ok(await AuditEvent.exists({ targetId: p.slice(1), "meta.reason": "approval_undone" }));
    assert.equal((await call(p + "/approve", reviewer, approvalBody())).status, 200);
    assert.equal((await call(p + "/publish", reviewer, {})).status, 200);
    assert.equal((await call(p + "/undo-approval", reviewer, {})).status, 409);
    assert.ok(!JSON.stringify((await call(p, parent)).json).includes("feedback"));
  });
});
