// Without the Jitsi settings there is no video room (BE-09)
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../helpers/api.js";

describe("lesson rooms when Jitsi is not set up (BE-09)", () => {
  before(startTestApp);
  after(stopTestApp);

  it("answers 503 to a lesson's own parent and teacher", async () => {
    const admin = await makeStaff("platform_admin");
    const teacher = await makeStaff("teacher");
    const parent = await registerParent();
    const child = await createChild(parent.token);
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });
    await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: child.id },
    });
    await api("/teacher/availability", {
      method: "PUT",
      token: teacher.token,
      body: { windows: [{ weekday: 1, start: "10:00", end: "11:00" }] },
    });
    const { json } = await api(`/children/${child.id}/bookings`, {
      method: "POST",
      token: parent.token,
      body: { teacherId: teacher.id, weekday: 1, start: "10:00" },
    });

    const res = await api(`/children/${child.id}/bookings/${json.booking.id}/room`, {
      method: "POST",
      token: parent.token,
    });
    assert.equal(res.status, 503);
    const forTeacher = await api(`/teacher/bookings/${json.booking.id}/room`, {
      method: "POST",
      token: teacher.token,
    });
    assert.equal(forTeacher.status, 503);
  });
});
