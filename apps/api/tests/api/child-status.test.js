import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import { startTestApp, stopTestApp, api, registerParent, createChild } from "../helpers/api.js";

import Child from "../../src/Models/Child.js";
import Progress from "../../src/Models/Progress.js";
import EvidenceEvent from "../../src/Models/EvidenceEvent.js";
import QuranAttempt from "../../src/Models/QuranAttempt.js";
import { DOMAINS } from "../../src/constants/index.js";
import config from "../../src/config/env.js";
import { dayOf } from "../../src/summaries/days.js";
import { weekOf, weekRange } from "../../src/summaries/weeks.js";

describe("parent dashboard child status", () => {
  let parent;
  let other;
  let child;

  before(async () => {
    await startTestApp();
    parent = await registerParent();
    other = await registerParent();
  });

  after(stopTestApp);

  beforeEach(async () => {
    await Progress.deleteMany({});
    await EvidenceEvent.deleteMany({});
    await QuranAttempt.deleteMany({});

    const made = await createChild(parent.token);

    const consent = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: {
        childId: made.id,
        status: "granted",
        policyVersion: "v1",
      },
    });

    assert.equal(consent.status, 201);
    child = await Child.findById(made.id);
  });

  const getStatus = (id = child._id, token = parent.token) =>
    api(`/children/${id}/status`, { token });

  const lesson = (completedAt) =>
    Progress.collection.insertOne({
      childId: child._id,
      familyId: child.familyId,
      contentId: new mongoose.Types.ObjectId(),
      status: "completed",
      completedAt,
    });

  it("returns the current week and all five domains", async () => {
    const res = await getStatus();

    assert.equal(res.status, 200);
    assert.equal(res.json.status, "success");
    assert.equal(res.json.childId, String(child._id));
    assert.equal(res.json.totalDays, 7);

    const period = weekOf(dayOf(new Date(), config.familyTimeZone));

    assert.equal(res.json.from, period.from);
    assert.equal(res.json.to, period.to);

    assert.equal(res.json.domains.length, 5);

    assert.deepEqual(
      res.json.domains.map((domain) => domain.domain),
      DOMAINS,
    );
  });

  it("returns zero active days when there is no activity", async () => {
    const res = await getStatus();

    assert.equal(res.status, 200);
    assert.equal(res.json.activeDays, 0);
    assert.equal(res.json.evidenceStatus, "limited");
  });

  it("returns null levels for unassessed domains", async () => {
    const res = await getStatus();

    assert.equal(res.status, 200);

    for (const domain of res.json.domains) {
      assert.equal(domain.status, "not_assessed");
      assert.equal(domain.level, null);
      assert.equal(domain.confidence, null);
    }
  });

  it("counts multiple activities on the same day only once", async () => {
    const now = new Date();

    await lesson(now);
    await lesson(now);
    await lesson(now);

    const res = await getStatus();

    assert.equal(res.status, 200);
    assert.equal(res.json.activeDays, 1);
  });

  it("counts activity on different days separately", async () => {
    const period = weekOf(dayOf(new Date(), config.familyTimeZone));

    const range = weekRange(period.from, config.familyTimeZone);

    await lesson(range.from);
    await lesson(new Date(range.to.getTime() - 1));

    const res = await getStatus();

    assert.equal(res.status, 200);
    assert.equal(res.json.activeDays, 2);
  });

  it("excludes activity from the previous week", async () => {
    const period = weekOf(dayOf(new Date(), config.familyTimeZone));

    const range = weekRange(period.from, config.familyTimeZone);

    await lesson(new Date(range.from.getTime() - 1));

    const res = await getStatus();

    assert.equal(res.status, 200);
    assert.equal(res.json.activeDays, 0);
  });

  it("rejects access from another family", async () => {
    const res = await getStatus(child._id, other.token);

    assert.equal(res.status, 404);
  });

  it("rejects a child without active consent", async () => {
    const made = await createChild(parent.token);

    const res = await getStatus(made.id);

    assert.equal(res.status, 404);
  });

  it("rejects access to an archived child", async () => {
    await Child.collection.updateOne({ _id: child._id }, { $set: { status: "archived" } });

    const res = await getStatus();

    assert.equal(res.status, 404);
  });

  it("returns 404 for a nonexistent child", async () => {
    const res = await getStatus(new mongoose.Types.ObjectId());

    assert.equal(res.status, 404);
  });
});
