import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import Child from "../../../src/features/children/models/Child.js";
import Content from "../../../src/features/content/models/Content.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";

import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";

import { weekOf, weekRange } from "../../../src/shared/weeks.js";

describe("weekly value", () => {
  let admin;
  let parent;
  let other;
  let child;
  let first;
  let second;
  let unrelated;
  let draft;

  const week = weekOf("2026-11-18").from;
  const oid = () => new mongoose.Types.ObjectId();

  const setValue = (token, body) =>
    api("/content/weekly-value", {
      method: "PUT",
      token,
      body,
    });

  const getValue = (token, selectedWeek = week) =>
    api(`/content/weekly-value?week=${selectedWeek}`, {
      token,
    });

  const getTasks = (token = parent.token, selectedWeek = week) =>
    api(`/children/${child._id}/tasks?week=${selectedWeek}`, {
      token,
    });

  const payload = () => ({
    week,
    name: {
      ar: "الكرم",
      en: "Generosity",
    },
    taskIds: [String(first._id), String(second._id)],
  });

  before(async () => {
    await startTestApp();

    admin = await makeStaff("content_admin");
    parent = await registerParent();
    other = await registerParent();

    const made = await createChild(parent.token);

    const consent = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: {
        childId: made._id,
        status: "granted",
        policyVersion: "v1",
      },
    });

    assert.equal(consent.status, 201);

    child = await Child.findById(made._id);

    const skill = await Competency.create({
      domain: "character",
      code: "WEEKLY-VALUE-TEST",
      name: {
        ar: "الكرم",
        en: "Generosity",
      },
    });

    const makeTask = (title, status = "published") =>
      Content.create({
        title,
        type: "task",
        ageBand: "9-11",
        language: "ar",
        domain: "character",
        level: 1,
        estimatedMinutes: 5,
        competencies: [skill._id],
        createdBy: oid(),
        reviewedBy: oid(),
        approvedAt: new Date(),
        status,
      });

    first = await makeTask("Share with others");
    second = await makeTask("Help a friend");
    unrelated = await makeTask("Other mission");
    draft = await makeTask("Draft mission", "draft");
  });

  after(stopTestApp);

  it("returns null when no weekly value exists", async () => {
    const res = await getTasks();

    assert.equal(res.status, 200);
    assert.equal(res.json.weeklyValue, null);
  });

  it("allows content admin to configure the weekly value", async () => {
    const res = await setValue(admin.token, payload());

    assert.equal(res.status, 200);
    assert.equal(res.json.weeklyValue.name.en, "Generosity");
    assert.equal(res.json.weeklyValue.name.ar, "الكرم");
    assert.equal(res.json.weeklyValue.taskIds.length, 2);
    const audit = await AuditEvent.findOne({
      action: "weekly_value.updated",
      targetId: res.json.weeklyValue._id,
    });

    assert.ok(audit);
    assert.equal(audit.actorRole, "content_admin");
  });

  it("allows admin to retrieve the configuration", async () => {
    const res = await getValue(admin.token);

    assert.equal(res.status, 200);
    assert.equal(res.json.weeklyValue.week, week);
  });

  it("rejects configuration by a parent", async () => {
    const res = await setValue(parent.token, payload());

    assert.equal(res.status, 403);
  });

  it("protects the admin configuration endpoint", async () => {
    assert.equal((await getValue(parent.token)).status, 403);
    assert.equal((await getValue(undefined)).status, 401);
  });

  it("rejects draft missions", async () => {
    const res = await setValue(admin.token, {
      ...payload(),
      taskIds: [String(draft._id)],
    });

    assert.equal(res.status, 400);
  });

  it("rejects nonexistent missions", async () => {
    const res = await setValue(admin.token, {
      ...payload(),
      taskIds: [String(oid())],
    });

    assert.equal(res.status, 400);
  });

  it("rejects duplicate mission ids", async () => {
    const res = await setValue(admin.token, {
      ...payload(),
      taskIds: [String(first._id), String(first._id)],
    });

    assert.equal(res.status, 400);
  });

  it("rejects invalid week dates", async () => {
    const res = await setValue(admin.token, {
      ...payload(),
      week: "2026-02-30",
    });

    assert.equal(res.status, 400);
  });

  it("returns zero progress before missions are assigned", async () => {
    const res = await getTasks();

    assert.equal(res.status, 200);
    assert.equal(res.json.weeklyValue.totalTasks, 0);
    assert.equal(res.json.weeklyValue.completedTasks, 0);
  });

  it("counts assigned and completed missions", async () => {
    const range = weekRange(week);

    await TaskAssignment.create({
      familyId: child.familyId,
      childId: child._id,
      taskId: first._id,
      assignedAt: range.from,
      completedAt: new Date(range.from.getTime() + 1000),
    });

    await TaskAssignment.create({
      familyId: child.familyId,
      childId: child._id,
      taskId: second._id,
      assignedAt: range.from,
    });

    const res = await getTasks();

    assert.equal(res.status, 200);
    assert.equal(res.json.weeklyValue.totalTasks, 2);
    assert.equal(res.json.weeklyValue.completedTasks, 1);
  });

  it("does not count unrelated missions", async () => {
    const range = weekRange(week);

    await TaskAssignment.create({
      familyId: child.familyId,
      childId: child._id,
      taskId: unrelated._id,
      assignedAt: range.from,
      completedAt: new Date(range.from.getTime() + 1000),
    });

    const res = await getTasks();

    assert.equal(res.json.weeklyValue.totalTasks, 2);
    assert.equal(res.json.weeklyValue.completedTasks, 1);
  });

  it("does not double count repeated missions", async () => {
    const range = weekRange(week);

    await TaskAssignment.create({
      familyId: child.familyId,
      childId: child._id,
      taskId: first._id,
      assignedAt: range.from,
    });

    const res = await getTasks();

    assert.equal(res.json.weeklyValue.totalTasks, 2);
    assert.equal(res.json.weeklyValue.completedTasks, 1);
  });

  it("returns null for another unconfigured week", async () => {
    const res = await getTasks(parent.token, "2020-01-05");

    assert.equal(res.status, 200);
    assert.equal(res.json.weeklyValue, null);
  });

  it("prevents access from another family", async () => {
    const res = await getTasks(other.token);

    assert.equal(res.status, 404);
  });

  it("returns the same value through the family tasks endpoint", async () => {
    const childRes = await getTasks();

    const familyRes = await api(`/tasks?childId=${child._id}&week=${week}`, {
      token: parent.token,
    });

    assert.equal(familyRes.status, 200);

    assert.deepEqual(familyRes.json.weeklyValue, childRes.json.weeklyValue);
  });
});
