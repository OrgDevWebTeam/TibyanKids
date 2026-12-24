import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import { startTestApp, stopTestApp, api, registerParent, createChild } from "../helpers/api.js";

import ArabicAttempt from "../../src/Models/ArabicAttempt.js";
import Child from "../../src/Models/Child.js";
import Competency from "../../src/Models/Competency.js";
import Progress from "../../src/Models/Progress.js";
import EvidenceEvent from "../../src/Models/EvidenceEvent.js";
import FaithAttempt from "../../src/Models/FaithAttempt.js";
import QuranAttempt from "../../src/Models/QuranAttempt.js";
import { DOMAINS } from "../../src/constants/index.js";
import config from "../../src/config/env.js";
import { addDays, dayOf, startOfDay } from "../../src/summaries/days.js";

describe("parent dashboard child status", () => {
  let parent;
  let other;
  let child;

  const oid = () => new mongoose.Types.ObjectId();

  const today = () => dayOf(new Date(), config.familyTimeZone);

  const at = (offset) => startOfDay(addDays(today(), offset), config.familyTimeZone);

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
    await ArabicAttempt.deleteMany({});
    await FaithAttempt.deleteMany({});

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
      contentId: oid(),
      status: "completed",
      completedAt,
    });

  const competency = (domain, active = true) =>
    Competency.create({
      domain,
      code: randomUUID(),
      name: { en: "Test skill", ar: "مهارة تجريبية" },
      active,
    });

  const evidence = (skill, occurredAt, result = "met") =>
    EvidenceEvent.collection.insertOne({
      childId: child._id,
      familyId: child.familyId,
      competencyId: skill._id,
      domain: skill.domain,
      sourceType: "activity",
      sourceId: oid(),
      result,
      weight: 1,
      occurredAt,
    });

  const subject = (res, domain) => res.json.domains.find((item) => item.domain === domain);

  it("returns the rolling seven days and all five domains", async () => {
    const res = await getStatus();

    assert.equal(res.status, 200);
    assert.equal(res.json.status, "success");
    assert.equal(res.json.childId, String(child._id));
    assert.equal(res.json.totalDays, 7);
    assert.equal(res.json.from, addDays(today(), -6));
    assert.equal(res.json.to, today());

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

  it("returns null for unassessed domains", async () => {
    const res = await getStatus();

    assert.equal(res.status, 200);

    for (const domain of res.json.domains) {
      assert.equal(domain.status, "not_assessed");
      assert.equal(domain.level, null);
      assert.equal(domain.confidence, null);

      if (domain.domain !== "quran") {
        assert.equal(domain.percentage, null);
        assert.equal(domain.change, null);
        assert.equal(domain.trend, null);
      }
    }
  });

  it("counts multiple activities on one day only once", async () => {
    await lesson(at(0));
    await lesson(at(0));
    await lesson(at(0));

    const res = await getStatus();

    assert.equal(res.json.activeDays, 1);
  });

  it("counts different active days separately", async () => {
    await lesson(at(-6));
    await lesson(at(0));

    const res = await getStatus();

    assert.equal(res.json.activeDays, 2);
  });

  it("counts Arabic steps, Faith answers and replays, but not audio that was too poor", async () => {
    const scope = { childId: child._id, familyId: child.familyId };
    await ArabicAttempt.collection.insertOne({
      ...scope,
      clientAttemptId: "heard",
      createdAt: at(-1),
    });
    await ArabicAttempt.collection.insertOne({
      ...scope,
      clientAttemptId: "poor",
      teacherDecision: "poor_audio",
      createdAt: at(-2),
    });
    await FaithAttempt.collection.insertOne({ ...scope, createdAt: at(-3) });
    await Progress.collection.insertOne({
      ...scope,
      contentId: oid(),
      status: "completed",
      completedAt: at(-20),
      replayedAt: at(-4),
    });

    const res = await getStatus();

    assert.equal(res.json.activeDays, 3);
  });

  it("excludes activity older than seven days", async () => {
    await lesson(at(-7));

    const res = await getStatus();

    assert.equal(res.json.activeDays, 0);
  });

  it("excludes future activity", async () => {
    await lesson(at(1));

    const res = await getStatus();

    assert.equal(res.json.activeDays, 0);
  });

  it("calculates subject percentage and improvement", async () => {
    const skill = await competency("character");

    await evidence(skill, at(-7));
    await evidence(skill, at(-3));
    await evidence(skill, at(0));

    const res = await getStatus();
    const s = subject(res, "character");

    assert.equal(res.status, 200);
    assert.equal(s.percentage, 80);
    assert.equal(s.previousPercentage, 40);
    assert.equal(s.change, 40);
    assert.equal(s.trend, "improved");
  });

  it("calculates subject decline", async () => {
    const skill = await competency("arabic");

    for (let i = 7; i <= 11; i++) {
      await evidence(skill, at(-i));
    }

    await evidence(skill, at(0), "not_met");

    const res = await getStatus();
    const s = subject(res, "arabic");

    assert.equal(s.previousPercentage, 100);
    assert.equal(s.percentage, 83);
    assert.equal(s.change, -17);
    assert.equal(s.trend, "declined");
  });

  it("returns steady for unchanged percentages", async () => {
    const skill = await competency("faith");

    for (let i = 7; i <= 11; i++) {
      await evidence(skill, at(-i));
    }

    await evidence(skill, at(0));

    const res = await getStatus();
    const s = subject(res, "faith");

    assert.equal(s.percentage, 100);
    assert.equal(s.change, 0);
    assert.equal(s.trend, "steady");
  });

  it("returns no change when previous evidence is missing", async () => {
    const skill = await competency("future_skills");

    await evidence(skill, at(0));

    const res = await getStatus();
    const s = subject(res, "future_skills");

    assert.equal(s.percentage, 40);
    assert.equal(s.previousPercentage, null);
    assert.equal(s.change, null);
    assert.equal(s.trend, null);
  });

  it("excludes future evidence from percentages", async () => {
    const skill = await competency("character");

    await evidence(skill, at(0));
    await evidence(skill, at(1));

    const res = await getStatus();

    assert.equal(subject(res, "character").percentage, 40);
  });

  it("excludes inactive competencies from percentages", async () => {
    const skill = await competency("faith", false);

    await evidence(skill, at(0));

    const res = await getStatus();

    assert.equal(subject(res, "faith").percentage, null);
  });
  it("returns a bilingual summary without recent activity", async () => {
    const res = await getStatus();

    assert.equal(res.status, 200);
    assert.match(res.json.summary.en, /No recent learning activity/);
    assert.ok(res.json.summary.ar.length > 0);
  });

  it("highlights improvement with sufficient evidence", async () => {
    const skill = await competency("character");

    await evidence(skill, at(-7));
    await evidence(skill, at(-4));
    await evidence(skill, at(-2));
    await evidence(skill, at(0));

    const res = await getStatus();

    assert.equal(res.status, 200);
    assert.equal(res.json.evidenceStatus, "sufficient");
    assert.match(res.json.summary.en, /progress in manners and values/);
    assert.match(res.json.summary.ar, /الآداب والقيم/);
  });

  it("does not make growth conclusions from sparse evidence", async () => {
    const skill = await competency("arabic");

    await evidence(skill, at(0));

    const res = await getStatus();

    assert.equal(res.json.evidenceStatus, "limited");
    assert.match(res.json.summary.en, /More learning evidence/);
  });

  it("uses supportive language when reinforcement is needed", async () => {
    const skill = await competency("arabic");

    for (let i = 7; i <= 11; i++) {
      await evidence(skill, at(-i));
    }

    await evidence(skill, at(-4), "not_met");
    await evidence(skill, at(-2), "not_met");
    await evidence(skill, at(0), "partly_met");

    const res = await getStatus();

    assert.equal(res.json.evidenceStatus, "sufficient");
    assert.match(res.json.summary.en, /Gentle practice in Arabic/);
    assert.match(res.json.summary.ar, /تعزيز التعلم/);
    assert.doesNotMatch(res.json.summary.en, /\b(weak|lazy|failure|bad|behind)\b/i);
  });

  it("does not use inactive competencies for summary conclusions", async () => {
    const skill = await competency("character", false);

    await evidence(skill, at(-4));
    await evidence(skill, at(-2));
    await evidence(skill, at(0));

    const res = await getStatus();

    assert.equal(res.json.evidenceStatus, "limited");
    assert.match(res.json.summary.en, /More learning evidence/);
  });

  it("does not use evidence from one domain to make conclusions about another", async () => {
    const character = await competency("character");
    const arabic = await competency("arabic");

    await evidence(character, at(-7));
    await evidence(character, at(-4));
    await evidence(character, at(-2));
    await evidence(character, at(0));

    await evidence(arabic, at(-7));
    await evidence(arabic, at(0));

    const res = await getStatus();

    assert.match(res.json.summary.en, /manners and values/);
    assert.doesNotMatch(res.json.summary.en, /Arabic/);
  });

  it("rejects access from another family", async () => {
    const res = await getStatus(child._id, other.token);

    assert.equal(res.status, 404);
  });

  it("requires authentication", async () => {
    const res = await api(`/children/${child._id}/status`);

    assert.equal(res.status, 401);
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
    const res = await getStatus(oid());

    assert.equal(res.status, 404);
  });
});
