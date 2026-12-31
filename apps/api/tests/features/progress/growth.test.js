import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import { DOMAINS } from "../../../src/shared/constants.js";
import { recordEvidence } from "../../../src/features/progress/services/growthService.js";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";

describe("growth map endpoint (API-004, FR-GRW-001, FR-GRW-003)", () => {
  let owner;
  let other;
  let child;
  let q1;
  let growth;

  const read = (token, id = child._id) => api(`/children/${id}/growth`, { token });
  const evidence = (competency, overrides = {}) =>
    recordEvidence({
      familyId: owner.familyId,
      childId: child._id,
      competencyId: competency._id,
      sourceType: "activity",
      weight: 0.5,
      result: "met",
      ...overrides,
    });

  before(async () => {
    await startTestApp();
    owner = await registerParent();
    other = await registerParent();

    child = await createChild(owner.token);
    const granted = await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: child._id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(granted.status, 201);

    q1 = await Competency.create({ domain: "quran", code: "Q-1", name: { ar: "أ", en: "One" } });
    await Competency.create({ domain: "quran", code: "Q-2", name: { ar: "ب", en: "Two" } });
    await Competency.create({ domain: "arabic", code: "A-1", name: { ar: "ج", en: "Three" } });
  });
  after(stopTestApp);

  it("says in words where the child stands, and where the evidence came from", async () => {
    const quran = async () =>
      (await read(owner.token)).json.domains.find((item) => item.domain === "quran");
    const before = await quran();
    assert.equal(before.summary, null);
    assert.deepEqual(before.evidenceBySource, { assessment: 0, activity: 0, observation: 0 });

    const second = await createChild(owner.token);
    await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: second._id, status: "granted", policyVersion: "v1" },
    });
    await evidence(q1, { childId: second._id });
    await evidence(q1, { childId: second._id, sourceType: "observation", weight: 0.3 });
    const { domains } = (await read(owner.token, second._id)).json;
    const after = domains.find((item) => item.domain === "quran");
    assert.deepEqual(after.evidenceBySource, { assessment: 0, activity: 1, observation: 1 });
    assert.match(after.summary.en, /^1 of 2 skills assessed so far, at level \d of 5\.$/);
    assert.ok(after.summary.ar);
  });

  it("lists all five domains as not assessed for a child with no evidence", async () => {
    const res = await read(owner.token);
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.json.domains.map((d) => d.domain),
      DOMAINS,
    );
    for (const domain of res.json.domains) {
      assert.equal(domain.status, "not_assessed");
      assert.equal(domain.level, null);
      assert.equal(domain.confidence, null);
    }
    const byName = Object.fromEntries(res.json.domains.map((d) => [d.domain, d]));
    assert.equal(byName.quran.totalCompetencies, 2);
    assert.equal(byName.arabic.totalCompetencies, 1);
    assert.equal(byName.faith.totalCompetencies, 0);
    assert.deepEqual(res.json.recentEvidence, []);
  });

  it("shows the level, confidence, next goal and recent evidence once there is evidence", async () => {
    for (let i = 0; i < 3; i += 1) await evidence(q1);

    const res = await read(owner.token);
    growth = Object.fromEntries(res.json.domains.map((d) => [d.domain, d]));

    assert.equal(growth.quran.status, "assessed");
    assert.equal(growth.quran.level, 4);
    assert.equal(growth.quran.confidence, "medium");
    assert.equal(growth.quran.assessedCompetencies, 1);
    assert.equal(growth.quran.nextGoal.code, "Q-2"); // the one never assessed
    assert.equal(growth.arabic.status, "not_assessed"); // untouched domains stay not assessed
    assert.equal(growth.faith.status, "not_assessed");

    const states = Object.fromEntries(growth.quran.competencies.map((c) => [c.code, c]));
    assert.equal(states["Q-1"].level, 4);
    assert.equal(states["Q-2"].status, "not_assessed");
    assert.equal(states["Q-2"].level, null);

    assert.equal(res.json.recentEvidence.length, 3);
    for (const item of res.json.recentEvidence) {
      assert.deepEqual(Object.keys(item).sort(), [
        "competencyId",
        "domain",
        "occurredAt",
        "result",
        "sourceType",
      ]);
    }
  });

  it("does not show a family id or any other family's data", async () => {
    const res = await read(owner.token);
    assert.ok(!JSON.stringify(res.json).includes(owner.familyId));
  });

  it("gives another family a 404 and logs the attempt", async () => {
    const res = await read(other.token);
    assert.equal(res.status, 404);

    const events = await AuditEvent.find({
      action: "access.denied",
      actorId: other.userId,
      targetId: child._id,
    });
    assert.equal(events.length, 1);
  });

  it("refuses anonymous users and staff", async () => {
    assert.equal((await api(`/children/${child._id}/growth`)).status, 401);
    const staff = await makeStaff("platform_admin");
    assert.equal((await read(staff.token)).status, 403);
  });

  it("returns the weeks since the child was added, up to today", async () => {
    const added = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
    await Child.collection.updateOne(
      { _id: (await Child.findById(child._id))._id },
      { $set: { createdAt: added } },
    );
    const res = await read(owner.token);

    assert.equal(res.status, 200);
    assert.equal(res.json.step, "week");
    // 61 days touch 9 or 10 calendar weeks
    assert.ok([9, 10].includes(res.json.history.length));
    assert.equal(res.json.createdOn, added.toISOString().slice(0, 10));
    assert.equal(res.json.from, res.json.createdOn);
    assert.equal(res.json.to, new Date().toISOString().slice(0, 10));

    for (const week of res.json.history) {
      assert.match(week.from, /^\d{4}-\d{2}-\d{2}$/);
      assert.match(week.to, /^\d{4}-\d{2}-\d{2}$/);

      assert.deepEqual(
        week.domains.map((d) => d.domain),
        DOMAINS,
      );

      assert.ok(week.from <= week.to);
    }

    for (let i = 1; i < res.json.history.length; i += 1) {
      assert.ok(res.json.history[i - 1].to < res.json.history[i].from);
    }
  });

  it("counts this week's evidence in this week only", async () => {
    const res = await read(owner.token);
    const now = res.json.history.at(-1).domains.find((d) => d.domain === "quran");
    assert.equal(now.evidenceCount, 3);

    for (const week of res.json.history.slice(0, -1)) {
      const quran = week.domains.find((d) => d.domain === "quran");

      assert.equal(quran.status, "not_assessed");
      assert.equal(quran.level, null);
      assert.equal(quran.evidenceCount, 0);
    }
  });

  it("reconstructs historical growth from past evidence", async () => {
    const past = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

    await evidence(q1, { occurredAt: past });

    const res = await read(owner.token);
    const latest = res.json.history.at(-2);
    const quran = latest.domains.find((d) => d.domain === "quran");

    assert.equal(quran.status, "assessed");
    assert.equal(quran.level, 2);
    assert.equal(quran.evidenceCount, 1);

    const oldest = res.json.history[0];
    const oldQuran = oldest.domains.find((d) => d.domain === "quran");

    assert.equal(oldQuran.status, "not_assessed");
    assert.equal(oldQuran.level, null);
  });

  it("returns the months since the child was added for the monthly view", async () => {
    // 100 days always touch the three months a monthly line needs; 60 can touch only two
    await Child.collection.updateOne(
      { _id: (await Child.findById(child._id))._id },
      { $set: { createdAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000) } },
    );
    const res = await api(`/children/${child._id}/growth?period=month`, { token: owner.token });

    assert.equal(res.status, 200);
    assert.equal(res.json.period, "month");
    assert.equal(res.json.step, "month");
    assert.equal(res.json.from, res.json.createdOn);

    for (const month of res.json.history) {
      assert.equal(month.from.slice(0, 7), month.to.slice(0, 7));
    }

    assert.equal(res.json.from, res.json.history[0].from);
    assert.equal(res.json.to, res.json.history.at(-1).to);
  });

  it("returns the last twelve months for the yearly view", async () => {
    await Child.collection.updateOne(
      { _id: (await Child.findById(child._id))._id },
      { $set: { createdAt: new Date(Date.now() - 500 * 24 * 60 * 60 * 1000) } },
    );
    const res = await api(`/children/${child._id}/growth?period=year`, { token: owner.token });

    assert.equal(res.status, 200);
    assert.equal(res.json.period, "year");
    assert.equal(res.json.history.length, 12);
  });

  it("supports custom weekly date ranges", async () => {
    const res = await api(
      `/children/${child._id}/growth?period=week&from=2025-01-01&to=2025-01-17`,
      { token: owner.token },
    );

    assert.equal(res.status, 200);
    assert.equal(res.json.from, "2025-01-01");
    assert.equal(res.json.to, "2025-01-17");

    assert.deepEqual(
      res.json.history.map(({ from, to }) => ({ from, to })),
      [
        { from: "2025-01-01", to: "2025-01-07" },
        { from: "2025-01-08", to: "2025-01-14" },
        { from: "2025-01-15", to: "2025-01-17" },
      ],
    );
  });

  it("supports custom monthly ranges with partial months", async () => {
    const res = await api(
      `/children/${child._id}/growth?period=month&from=2025-01-15&to=2025-03-10`,
      { token: owner.token },
    );

    assert.equal(res.status, 200);

    assert.deepEqual(
      res.json.history.map(({ from, to }) => ({ from, to })),
      [
        { from: "2025-01-15", to: "2025-01-31" },
        { from: "2025-02-01", to: "2025-02-28" },
        { from: "2025-03-01", to: "2025-03-10" },
      ],
    );
  });

  it("rejects invalid growth history filters", async () => {
    const queries = [
      "period=day",
      "from=2025-01-01",
      "to=2025-01-01",
      "from=2025-03-01&to=2025-01-01",
      "from=2025-02-30&to=2025-03-01",
      "from=2024-01-01&to=2025-12-31",
      "from=2099-01-01&to=2099-01-31",
      "unknown=true",
    ];

    for (const query of queries) {
      const res = await api(`/children/${child._id}/growth?${query}`, { token: owner.token });

      assert.equal(res.status, 400, query);
    }
  });

  it("says in both languages that a period had no time on the planets", async () => {
    const res = await api(
      `/children/${child._id}/growth?period=month&from=2025-01-01&to=2025-03-31`,
      { token: owner.token },
    );

    assert.equal(res.status, 200);
    assert.deepEqual(res.json.narrative, {
      en: "No time on the planets in this period yet.",
      ar: "لا وقت على الكواكب في هذه الفترة بعد.",
    });
  });
});
