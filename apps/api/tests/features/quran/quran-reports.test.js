// A teacher flags the Quran content of an ayah (Teacher dashboard, 11 · Recitation review)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, registerParent, makeStaff } from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import QuranReport from "../../../src/features/quran/models/QuranReport.js";

describe("POST /teacher/quran-reports", () => {
  let teacher;

  before(async () => {
    await startTestApp();
    await QuranReport.init();
  });
  after(stopTestApp);

  beforeEach(async () => {
    await QuranReport.deleteMany({});
    await AuditEvent.collection.deleteMany({});
    teacher = await makeStaff("teacher");
  });

  const report = (token, body) => api("/teacher/quran-reports", { method: "POST", token, body });

  it("saves the report with the ayah and the teacher, and audits it", async () => {
    const res = await report(teacher.token, {
      surah: 112,
      ayah: 3,
      reason: "verse_text",
      details: "The tashkeel on the last word",
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.report.status, "open");
    assert.equal(res.json.report.reason, "verse_text");

    const saved = await QuranReport.findById(res.json.report.id).lean();
    assert.equal(saved.surah, 112);
    assert.equal(saved.ayah, 3);
    assert.equal(String(saved.reporterId), teacher.id);
    assert.equal(saved.reporterRole, "teacher");
    assert.equal(saved.details, "The tashkeel on the last word");

    const audit = await AuditEvent.findOne({ action: "content.reported" }).lean();
    assert.equal(audit.targetType, "QuranReport");
    assert.deepEqual(audit.meta, { reason: "verse_text" });
  });

  it("takes one open report per teacher and ayah", async () => {
    assert.equal(
      (await report(teacher.token, { surah: 112, ayah: 3, reason: "reference_audio" })).status,
      201,
    );
    const again = await report(teacher.token, { surah: 112, ayah: 3, reason: "inappropriate" });
    assert.equal(again.status, 409);

    const other = await makeStaff("teacher");
    assert.equal(
      (await report(other.token, { surah: 112, ayah: 3, reason: "inappropriate" })).status,
      201,
    );
    assert.equal(
      (await report(teacher.token, { surah: 112, ayah: 4, reason: "inappropriate" })).status,
      201,
    );
  });

  it("refuses an unknown reason, other without details, extra fields and a missing ayah", async () => {
    const cases = [
      { surah: 112, ayah: 3, reason: "boring" },
      { surah: 112, ayah: 3, reason: "other" },
      { surah: 112, ayah: 3, reason: "other", details: "   " },
      { surah: 112, ayah: 3, reason: "inappropriate", childId: "x" },
      { surah: 112, ayah: 3, reason: "inappropriate", details: "x".repeat(501) },
      { surah: 0, ayah: 3, reason: "inappropriate" },
    ];
    for (const body of cases) {
      assert.equal((await report(teacher.token, body)).status, 400, JSON.stringify(body));
    }
    // A real surah number, but an ayah the platform does not serve
    assert.equal(
      (await report(teacher.token, { surah: 112, ayah: 200, reason: "inappropriate" })).status,
      404,
    );
    assert.equal(await QuranReport.countDocuments(), 0);
  });

  it("is for teachers only", async () => {
    const parent = await registerParent();
    const body = { surah: 112, ayah: 3, reason: "inappropriate" };
    assert.equal((await report(parent.token, body)).status, 403);
    assert.equal((await report(undefined, body)).status, 401);
  });
});
