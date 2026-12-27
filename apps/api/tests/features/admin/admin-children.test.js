import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import {
  startTestApp,
  stopTestApp,
  api,
  apiRaw,
  registerParent,
  makeStaff,
  createChild,
} from "../../helpers/api.js";

const PATH = "/admin/children";

describe("admin list to pick a child (GET /admin/children)", () => {
  let admin;
  let teacher;
  let contentAdmin;
  let parent;
  let rania;
  let waiting;

  const consent = (who, child) =>
    api("/consents", {
      method: "POST",
      token: who.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });

  before(async () => {
    await startTestApp();
    admin = await makeStaff("platform_admin");
    teacher = await makeStaff("teacher");
    contentAdmin = await makeStaff("content_admin");

    parent = await registerParent();
    rania = await createChild(parent.token, { name: "Rania" });
    await consent(parent, rania);
    // No consent yet: cannot be given a teacher, so not listed
    waiting = await createChild(parent.token, { name: "Ranim" });

    const other = await registerParent();
    const ranya = await createChild(other.token, { name: "Ranya" });
    await consent(other, ranya);
    await createChild(other.token, { name: "Omar" }).then((child) => consent(other, child));

    await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: rania.id },
    });
  });
  after(stopTestApp);

  it("is only for a platform admin", async () => {
    assert.equal((await api(`${PATH}?search=ra`)).status, 401);
    for (const who of [parent, teacher, contentAdmin]) {
      assert.equal((await api(`${PATH}?search=ra`, { token: who.token })).status, 403);
    }
  });

  it("finds active children by letters of their name, with only what tells them apart", async () => {
    const res = await api(`${PATH}?search=RAN`, { token: admin.token });
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.json.children.map((child) => child.name),
      ["Rania", "Ranya"],
    );

    const [first] = res.json.children;
    assert.deepEqual(Object.keys(first).sort(), [
      "ageBand",
      "id",
      "name",
      "parentName",
      "teachers",
    ]);
    assert.equal(first.id, rania.id);
    assert.equal(first.ageBand, "9-11");
    assert.match(first.parentName, /^Parent \d+$/);
    assert.equal(first.teachers, 1);
    assert.equal(res.json.children[1].teachers, 0);
    assert.ok(!res.json.children.some((child) => child.id === waiting.id));
  });

  it("finds a child by their whole id", async () => {
    const res = await api(`${PATH}?search=${rania.id}`, { token: admin.token });
    assert.deepEqual(
      res.json.children.map((child) => child.id),
      [rania.id],
    );
  });

  it("takes signs that mean something in a pattern as letters", async () => {
    const res = await api(`${PATH}?search=${encodeURIComponent(".*")}`, { token: admin.token });
    assert.equal(res.status, 200);
    assert.equal(res.json.children.length, 0);
  });

  it("keeps to the limit", async () => {
    const res = await api(`${PATH}?search=r&limit=1`, { token: admin.token });
    assert.equal(res.status, 400);
    const one = await api(`${PATH}?search=ra&limit=1`, { token: admin.token });
    assert.equal(one.json.children.length, 1);
  });

  it("refuses a missing, short or long search and unknown parameters", async () => {
    for (const query of [
      "",
      "search=a",
      `search=${"a".repeat(51)}`,
      "search=ra&limit=51",
      "search=ra&all=1",
    ]) {
      const res = await api(`${PATH}?${query}`, { token: admin.token });
      assert.equal(res.status, 400, `${query} should be refused`);
    }
  });

  it("writes each search to the audit log, without the search text", async () => {
    const before = await AuditEvent.countDocuments({
      action: "child.data_accessed",
      actorId: admin.id,
    });
    const res = await apiRaw(`${PATH}?search=omar`, { token: admin.token });
    assert.equal(res.headers.get("cache-control"), "no-store");

    const events = await AuditEvent.find({ action: "child.data_accessed", actorId: admin.id })
      .sort({ createdAt: -1 })
      .lean();
    assert.equal(events.length, before + 1);
    assert.deepEqual(events[0].meta, { reason: "admin child search", field: "name" });
    assert.ok(!JSON.stringify(events[0]).toLowerCase().includes("omar"));
  });
});
