// An object sent where the admin console's routes take a text or a number, such as { "$ne": null },
// would change what a database query means. Each one is refused, and nothing is changed.
import { it, after, before } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, makeStaff, registerParent } from "../../helpers/api.js";
import ContentReport from "../../../src/features/content/models/ContentReport.js";
import PlatformSettings from "../../../src/shared/models/PlatformSettings.js";
import RecoveryCase from "../../../src/features/admin/models/RecoveryCase.js";
import SupportFlag from "../../../src/features/children/models/SupportFlag.js";
import User from "../../../src/features/accounts/models/User.js";

const OBJECTS = [{ $ne: null }, { $gt: "" }, { $in: [0, 1] }, ["x"], {}];
let admin;
let parent;
let flag;
let report;
const send = (path, body, method = "POST") =>
  api("/admin" + path, { method, token: admin.token, body });

before(async () => {
  await startTestApp();
  admin = await makeStaff("platform_admin");
  parent = await registerParent();
  flag = await SupportFlag.create({
    targetType: "User",
    targetId: parent.userId,
    reason: "Check access",
    description: "Private",
    priority: "low",
    creator: admin.id,
  });
  const { json } = await api("/reports", {
    method: "POST",
    token: parent.token,
    body: { type: "technical", subject: "Sound", description: "None" },
  });
  report = json.report.id;
});
after(stopTestApp);

/** Sends `good` with each object in place of `field`, which must always be a 400. */
async function refusesObjects(path, good, field, method) {
  for (const value of OBJECTS) {
    const { status } = await send(path, { ...good, [field]: value }, method);
    assert.equal(status, 400, `${path} ${field} ${JSON.stringify(value)}`);
  }
}

it("in support flags", async () => {
  const before = JSON.stringify(await SupportFlag.find().select("+notes +history").lean());
  const path = "/support-flags/" + flag.id;
  for (const field of ["version", "owner", "priority", "status"])
    await refusesObjects(path, { version: 0, priority: "high" }, field, "PATCH");
  for (const field of ["version", "text"])
    await refusesObjects(path + "/notes", { version: 0, text: "Called" }, field);
  for (const field of ["version", "outcome", "note"])
    await refusesObjects(
      path + "/resolve",
      { version: 0, outcome: "issue_resolved", note: "Done" },
      field,
    );
  // A field that is not on the list cannot reach the update either
  const extra = {
    version: 0,
    priority: "high",
    creator: parent.userId,
    $set: { status: "resolved" },
  };
  assert.equal((await send(path, extra, "PATCH")).status, 400);
  assert.equal(JSON.stringify(await SupportFlag.find().select("+notes +history").lean()), before);
});

it("in reports", async () => {
  const path = "/reports/" + report;
  for (const field of ["version", "owner"])
    await refusesObjects(path + "/assign", { version: 0, owner: admin.id }, field);
  for (const field of ["version", "note"])
    await refusesObjects(path + "/resolve", { version: 0, note: "Done" }, field);
  await refusesObjects(path + "/dismiss", { version: 0 }, "version");
  const saved = await ContentReport.findById(report).lean();
  assert.deepEqual([saved.status, saved.assignedTo, saved.version], ["open", null, 0]);
});

it("in account recovery", async () => {
  const good = { userId: parent.userId, source: "phone", reason: "lost_email" };
  for (const field of ["userId", "flagId", "source", "reason"])
    await refusesObjects("/recovery", { ...good, flagId: flag.id }, field);
  for (const query of ["userId[$ne]=x", "userId[]=x", `userId=${parent.userId}&userId=x`])
    assert.equal(
      (await api("/admin/recovery?" + query, { token: admin.token })).status,
      400,
      query,
    );
  assert.equal(await RecoveryCase.countDocuments(), 0);
});

it("in the settings", async () => {
  const good = { version: 0, changes: { timeZone: { from: "UTC", to: "Asia/Amman" } } };
  await refusesObjects("/settings", good, "version");
  for (const to of OBJECTS) {
    const changes = { timeZone: { from: "UTC", to } };
    assert.equal((await send("/settings", { ...good, changes })).status, 400);
  }
  assert.equal(await PlatformSettings.countDocuments(), 0);
});

it("and the same requests still work with plain values", async () => {
  const path = "/support-flags/" + flag.id;
  const owned = await send(path, { version: 0, owner: admin.id, status: "in_progress" }, "PATCH");
  assert.deepEqual([owned.status, owned.json.flag.status], [200, "in_progress"]);
  assert.equal((await send(path, { version: 1, owner: null }, "PATCH")).status, 200);
  const saved = await SupportFlag.findById(flag.id).lean();
  assert.deepEqual([saved.owner, saved.priority, saved.version], [null, "low", 2]);
  assert.equal(
    (await send(`/reports/${report}/assign`, { version: 0, owner: admin.id })).status,
    200,
  );
  assert.equal((await send(`/reports/${report}/dismiss`, { version: 1 })).status, 200);
  // Only the admin who has the flag may start a recovery from it
  assert.equal((await send(path, { version: 2, owner: admin.id }, "PATCH")).status, 200);
  const opened = await send("/recovery", {
    userId: parent.userId,
    flagId: flag.id,
    source: "phone",
    reason: "lost_email",
  });
  assert.equal(opened.status, 201);
  const changes = { timeZone: { from: "UTC", to: "Asia/Amman" } };
  assert.equal((await send("/settings", { version: 0, changes })).status, 200);
  assert.equal(await User.countDocuments({ _id: admin.id, status: "active" }), 1);
});
