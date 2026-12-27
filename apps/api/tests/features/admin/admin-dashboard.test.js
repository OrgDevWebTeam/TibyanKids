// The numbers on the platform admin's first page
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import ContentReport from "../../../src/features/content/models/ContentReport.js";
import Family from "../../../src/features/accounts/models/Family.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import RewardEvent from "../../../src/features/progress/models/RewardEvent.js";
import SupportFlag from "../../../src/features/children/models/SupportFlag.js";
import User from "../../../src/features/accounts/models/User.js";

const HOUR = 60 * 60 * 1000;
const ago = (hours) => new Date(Date.now() - hours * HOUR);
const newId = () => new mongoose.Types.ObjectId();

describe("admin dashboard", () => {
  let admin;

  before(startTestApp);
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [User, Family, Child, AuditEvent, ContentReport]) {
      await Model.collection.deleteMany({});
    }
    admin = await makeStaff("platform_admin");
  });

  const dashboard = (query = "", who = admin) =>
    api(`/admin/dashboard${query}`, { token: who.token });
  // Written past the model, because it sets createdAt itself
  const event = (action, hours, more = {}) =>
    AuditEvent.collection.insertOne({
      action,
      result: "success",
      actorId: new mongoose.Types.ObjectId(admin.id),
      actorRole: "platform_admin",
      createdAt: ago(hours),
      ...more,
    });
  const report = (hours, status = "open") =>
    ContentReport.collection.insertOne({
      contentId: newId(),
      reporterId: newId(),
      reporterRole: "parent",
      reason: "other",
      details: "Private words",
      status,
      createdAt: ago(hours),
    });

  it("counts every open report, the new ones to handle and the signed-in admin's unread", async () => {
    const shell = () => api("/admin/shell", { token: admin.token });
    assert.deepEqual((await shell()).json, {
      status: "success",
      unread: 0,
      openReports: 0,
      newReports: 0,
      openFlags: 0,
    });
    await report(1);
    await ContentReport.collection.insertMany(
      ["open", "fixed", "dismissed"].map((status) => ({
        type: "technical",
        status,
        description: "private",
      })),
    );
    const userId = new mongoose.Types.ObjectId(admin.id);
    await Notification.collection.insertMany([
      { userId, readAt: null },
      { userId, readAt: new Date() },
      { userId: newId(), readAt: null },
    ]);
    assert.deepEqual((await shell()).json, {
      status: "success",
      unread: 1,
      openReports: 2,
      newReports: 1,
      openFlags: 0,
    });
  });
  it("restricts shell counts to platform administrators", async () => {
    assert.equal((await api("/admin/shell")).status, 401);
    for (const role of ["teacher", "content_admin", "reviewer"]) {
      const { token } = await makeStaff(role);
      assert.equal((await api("/admin/shell", { token })).status, 403);
    }
    const { token } = await registerParent();
    assert.equal((await api("/admin/shell", { token })).status, 403);
  });

  it("scopes the overview, compares adjacent periods and never includes private audit data", async () => {
    const overview = (days) => dashboard("?view=overview&days=" + days);
    const empty = (await overview(7)).json;
    assert.equal(empty.supportFlags, 0);
    assert.deepEqual(empty.recentAudit, []);
    assert.ok(empty.timeZone && Date.parse(empty.asOf));
    await report(1);
    for (const hours of [1, 10 * 24, 11 * 24])
      await ContentReport.collection.insertOne({
        type: "technical",
        status: "open",
        createdAt: ago(hours),
      });
    await event("user.suspended", 1, { meta: { reason: "private note" } });
    await event("role.changed", 25, { actorRole: "child" });
    await event("audit.exported", 26);
    await event("audit.exported", -1);
    await event("child.data_accessed", 2, { targetId: newId(), meta: { reason: "private" } });
    const data = (await overview(7)).json;
    assert.deepEqual(data.reports, { open: 2, now: 4, new: 2, newBefore: 2 });
    assert.equal(
      data.reports.now,
      (await api("/admin/shell", { token: admin.token })).json.openReports,
    );
    assert.equal(data.highRisk.recent[0].by, "platform_admin");
    assert.equal(data.highRisk.recent[1].by, null);
    assert.deepEqual(Object.keys(data.recentAudit[0]).sort(), ["action", "at", "result"]);
    assert.equal(data.recentAudit.length, 4);
    assert.doesNotMatch(
      JSON.stringify(data),
      /private|actorId|targetId|reason|people|account|meta/,
    );
    for (const days of [7, 30, 90]) {
      const other = (await overview(days)).json;
      assert.deepEqual([other.highRisk.new, other.highRisk.newBefore], [3, 0]);
      if (days !== 7) assert.deepEqual(other.reports, { open: 4, now: 4, new: 4, newBefore: 0 });
    }
    const day = (await overview(1)).json;
    assert.deepEqual([day.highRisk.new, day.highRisk.newBefore], [1, 2]);
    assert.deepEqual(
      day.highRisk.recent.map(({ action }) => action),
      ["user.suspended"],
    );
    assert.equal(day.recentAudit.length, 2);
    assert.deepEqual(day.reports, { open: 2, now: 4, new: 2, newBefore: 0 });
    assert.equal((await overview(8)).status, 400);
    assert.equal((await dashboard("?view=overview", await makeStaff("reviewer"))).status, 403);
  });

  it("counts the accounts and flags of the period, and beside them all there are now", async () => {
    const joined = async (who, days) =>
      User.collection.updateOne(
        { _id: new mongoose.Types.ObjectId(who.userId ?? who.id) },
        { $set: { createdAt: ago(days * 24) } },
      );
    await registerParent({ verified: false });
    const older = await registerParent({ verified: false });
    await joined(older, 20);
    // Joined long ago. What counts is when they were suspended, and that they still are.
    const suspended = async (days, status = "suspended") => {
      const who = await makeStaff("teacher");
      await joined(who, 200);
      await User.updateOne({ _id: who.id }, { $set: { status } });
      const target = { targetType: "User", targetId: new mongoose.Types.ObjectId(who.id) };
      await event("user.suspended", days * 24, target);
      await event("user.suspended", days * 24, target);
    };
    await suspended(0.5);
    await suspended(3);
    await suspended(60);
    await suspended(0.5, "active");
    await SupportFlag.collection.deleteMany({});
    await SupportFlag.collection.insertMany(
      [
        [1, "open"],
        [5 * 24, "open"],
        [2, "resolved"],
      ].map(([hours, status], i) => ({ reference: "SF-" + i, status, createdAt: ago(hours) })),
    );

    const of = async (days) => {
      const { needAttention, supportFlags, supportFlagsNow } = (
        await dashboard("?view=overview&days=" + days)
      ).json;
      const { pending, suspended: held, total, now } = needAttention;
      assert.deepEqual([total, now, supportFlagsNow], [pending + held, 5, 2]);
      return [pending, held, supportFlags];
    };
    assert.deepEqual(await of(1), [1, 1, 1]);
    assert.deepEqual(await of(7), [1, 2, 2]);
    assert.deepEqual(await of(30), [2, 2, 2]);
    assert.deepEqual(await of(90), [2, 3, 2]);
    await SupportFlag.collection.deleteMany({});
  });

  it("counts who used the platform in the period, by role, without closed accounts", async () => {
    const used = (id, days, more = {}) =>
      User.updateOne({ _id: id }, { $set: { lastActiveAt: ago(days * 24), ...more } });
    const parents = [await registerParent(), await registerParent(), await registerParent()];
    await used(parents[0].userId, 2);
    await used(parents[1].userId, 20);
    await used(parents[2].userId, 1, { status: "suspended" });
    await used((await makeStaff("teacher")).id, 3);
    await makeStaff("reviewer"); // never came
    const child = newId();
    const learned = (days) => ({
      _id: mongoose.Types.ObjectId.createFromTime(Math.floor(ago(days * 24) / 1000)),
      childId: child,
      key: "day" + days,
      clientAttemptId: "day" + days,
    });
    await RewardEvent.collection.insertMany([learned(1), learned(2)]);
    await QuranAttempt.collection.insertMany([learned(3), { ...learned(15), childId: newId() }]);

    const active = async (days) => {
      const { total, roles } = (await dashboard("?view=overview&days=" + days)).json.activeUsers;
      return [total, ...roles.map((row) => row.role + " " + row.total)];
    };
    const others = ["content_admin 0", "reviewer 0", "platform_admin 1"];
    assert.deepEqual(await active(7), [4, "child 1", "parent 1", "teacher 1", ...others]);
    assert.deepEqual(await active(30), [6, "child 2", "parent 2", "teacher 1", ...others]);
  });

  it("answers with zeros when there is nothing yet", async () => {
    const { status, json } = await dashboard();
    assert.equal(status, 200);
    assert.deepEqual(json, {
      status: "success",
      days: 7,
      needAttention: { total: 0, pending: 0, suspended: 0, now: 0 },
      reports: { open: 0, now: 0, new: 0, newBefore: 0 },
      highRisk: { new: 0, newBefore: 0, recent: [] },
      people: [
        { role: "child", total: 0, new: 0 },
        { role: "parent", total: 0, new: 0 },
        { role: "teacher", total: 0, new: 0 },
        { role: "content_admin", total: 0, new: 0 },
        { role: "reviewer", total: 0, new: 0 },
        { role: "platform_admin", total: 1, new: 1 },
      ],
    });
  });

  it("counts who can use the platform, and who is new in the period", async () => {
    const parent = await registerParent();
    const child = await createChild(parent.token);
    await createChild(parent.token); // waits for consent, so it is not counted
    await Child.updateOne({ _id: child.id }, { $set: { status: "active" } });
    const old = await makeStaff("teacher");
    await User.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(old.id) },
      { $set: { createdAt: ago(10 * 24) } },
    );
    await makeStaff("teacher");
    await registerParent({ verified: false });
    const suspended = await makeStaff("reviewer");
    await User.updateOne({ _id: suspended.id }, { $set: { status: "suspended" } });
    await event("user.suspended", 1, {
      targetType: "User",
      targetId: new mongoose.Types.ObjectId(suspended.id),
    });

    const { json } = await dashboard();
    const of = (answer, role) => {
      const row = answer.people.find((each) => each.role === role);
      return [row.total, row.new];
    };
    assert.deepEqual(json.needAttention, { total: 2, pending: 1, suspended: 1, now: 2 });
    assert.deepEqual(of(json, "child"), [1, 1]);
    assert.deepEqual(of(json, "parent"), [1, 1]);
    assert.deepEqual(of(json, "teacher"), [2, 1]);
    assert.deepEqual(of(json, "reviewer"), [0, 0]);
    assert.deepEqual(of((await dashboard("?days=30")).json, "teacher"), [2, 2]);
  });

  it("counts the open reports, and the new ones beside the period before", async () => {
    await report(1);
    await report(2, "fixed");
    await report(9 * 24);
    await report(20 * 24);
    assert.deepEqual((await dashboard()).json.reports, {
      open: 1,
      now: 3,
      new: 2,
      newBefore: 1,
    });
    assert.deepEqual((await dashboard("?days=30")).json.reports, {
      open: 3,
      now: 3,
      new: 4,
      newBefore: 0,
    });
  });

  it("shows the latest high-risk actions with who did them, and only those", async () => {
    const teacher = await makeStaff("teacher");
    await User.updateOne({ _id: teacher.id }, { $set: { name: "Omar" } });
    await User.updateOne({ _id: admin.id }, { $set: { name: "Huda" } });
    const target = { targetType: "User", targetId: new mongoose.Types.ObjectId(teacher.id) };
    await event("role.changed", 1, {
      ...target,
      meta: { fromRole: "teacher", toRole: "content_admin" },
    });
    await event("user.suspended", 2, { ...target, meta: { reason: "shared_login" } });
    await event("audit.exported", 30);
    await event("child.data_accessed", 1, { targetType: "Child", targetId: newId() });
    await event("consent.granted", 1);

    const { highRisk } = (await dashboard()).json;
    assert.deepEqual([highRisk.new, highRisk.newBefore], [3, 0]);
    assert.deepEqual(
      highRisk.recent.map(({ action }) => action),
      ["role.changed", "user.suspended", "audit.exported"],
    );
    const { id, at, ...first } = highRisk.recent[0];
    assert.ok(id && at);
    assert.deepEqual(first, {
      action: "role.changed",
      result: "success",
      by: "Huda",
      account: { id: teacher.id, name: "Omar" },
      fromRole: "teacher",
      toRole: "content_admin",
      reason: null,
    });
    assert.equal(highRisk.recent[1].reason, "shared_login");
    assert.equal(highRisk.recent[2].account, null);
  });

  it("gives 5 actions at most, also when an account was deleted since", async () => {
    for (let hours = 1; hours <= 6; hours += 1) {
      await event("user.suspended", hours, {
        actorId: newId(),
        targetType: "User",
        targetId: newId(),
      });
    }
    const { recent, new: count } = (await dashboard()).json.highRisk;
    assert.deepEqual([recent.length, count], [5, 6]);
    assert.deepEqual([recent[0].by, recent[0].account.name], [null, null]);
  });

  it("gives away no child, email or report text", async () => {
    const parent = await registerParent();
    await createChild(parent.token);
    await report(1);
    await event("user.suspended", 1, {
      targetType: "User",
      targetId: new mongoose.Types.ObjectId(parent.userId),
    });
    const text = JSON.stringify((await dashboard()).json);
    assert.doesNotMatch(text, /Sara|@test|Private|hash/i);
  });

  it("refuses another period and unknown fields", async () => {
    for (const query of ["?days=2", "?days=all", "?days[$gt]=7", "?from=2026-12-01"]) {
      assert.equal((await dashboard(query)).status, 400, query);
    }
  });

  it("is for platform admins only", async () => {
    const others = [await registerParent()];
    for (const role of ["teacher", "content_admin", "reviewer"]) others.push(await makeStaff(role));
    for (const who of others) assert.equal((await dashboard("", who)).status, 403);
    assert.equal((await dashboard("", {})).status, 401);
  });
});
