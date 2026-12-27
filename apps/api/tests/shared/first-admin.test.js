// The first platform admin of a new server (src/shared/database/firstAdmin.js)
import { after, before, it } from "node:test";
import assert from "node:assert/strict";
import { api, registerParent, startTestApp, stopTestApp } from "../helpers/api.js";

const { default: AuditEvent } = await import("../../src/shared/models/AuditEvent.js");
const { default: User } = await import("../../src/features/accounts/models/User.js");
const { createFirstAdmin } = await import("../../src/shared/database/firstAdmin.js");

const ADMIN = { name: "Head", email: "head@tibyan-school.io", password: "A-long-Password1" };

before(startTestApp);
after(stopTestApp);

it("refuses a weak password, an address without a mailbox and one in use", async () => {
  await assert.rejects(createFirstAdmin({ ...ADMIN, password: "Short!1" }), /12 characters/);
  await assert.rejects(createFirstAdmin({ ...ADMIN, password: "no-capital-letter" }), /capital/);
  await assert.rejects(createFirstAdmin({ ...ADMIN, email: "head@school.test" }), /real email/);
  await registerParent();
  const { email } = await User.findOne({ role: "parent" }).lean();
  await assert.rejects(createFirstAdmin({ ...ADMIN, email }));
  assert.equal(await User.countDocuments({ role: "platform_admin" }), 0);
});

it("makes one admin who can sign in, once", async () => {
  const admin = await createFirstAdmin(ADMIN);
  const login = await api("/auth/login", {
    method: "POST",
    body: { email: ADMIN.email, password: ADMIN.password },
  });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  assert.equal(login.json.user.role, "platform_admin");
  const [event] = await AuditEvent.find({ targetId: admin._id, action: "user.created" }).lean();
  assert.equal(event.meta.toRole, "platform_admin");
  assert.ok(!JSON.stringify(event).includes(ADMIN.email));

  // Not another one, also once the first is suspended
  await User.updateOne({ _id: admin._id }, { $set: { status: "suspended" } });
  await assert.rejects(createFirstAdmin({ ...ADMIN, email: "two@tibyan-school.io" }), /already/);
});
