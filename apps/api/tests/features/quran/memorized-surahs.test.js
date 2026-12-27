// The surahs a child knows by heart: marked only by a Quran teacher who has the child
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import PlanetOrder from "../../../src/features/content/models/PlanetOrder.js";
import TeacherProfile from "../../../src/features/teaching/models/TeacherProfile.js";

import {
  quranSurah,
  setUploadedAyat,
  uploadedAyat,
} from "../../../src/features/quran/services/referenceAyat.js";

describe("memorized surahs", () => {
  let admin;
  let teacher;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await createChild(parent.token);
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
  });

  const path = (surah) =>
    `/teacher/children/${child.id}/memorized-surahs${surah === undefined ? "" : `/${surah}`}`;
  const mark = (surah, memorized = true, who = teacher) =>
    api(path(surah), { method: "PUT", token: who.token, body: { memorized } });
  const list = (who = teacher) => api(path(), { token: who.token });
  const progress = async () =>
    (await api(`/children/${child.id}/quran-progress`, { token: parent.token })).json.progress;

  it("the teacher marks a surah, the parent sees it, and the teacher takes it back", async () => {
    assert.ok((await list()).json.surahs.every((s) => !s.memorized && s.ayatRight === 0));
    assert.equal((await mark(108)).status, 200);
    assert.equal((await mark(108)).status, 200); // twice changes nothing

    const marked = (await list()).json.surahs.filter((s) => s.memorized);
    assert.deepEqual(
      marked.map((s) => [s.surah, s.ayat]),
      [[108, 3]],
    );
    const seen = await progress();
    const kawthar = seen.surahs.find((s) => s.surah === 108);
    assert.deepEqual(
      [seen.surahsMemorized, kawthar.status, kawthar.percent, Boolean(kawthar.memorizedAt)],
      [1, "memorized", 100, true],
    );

    assert.equal((await mark(108, false)).status, 200);
    assert.equal((await progress()).surahsMemorized, 0);
    const events = await AuditEvent.find({ action: "child.surah_memorized", targetId: child.id });
    assert.equal(events.length, 2);
  });

  it("lists the content admin's surahs, an uploaded one too, in their order", async (t) => {
    t.after(async () => {
      setUploadedAyat([]);
      await PlanetOrder.deleteMany({});
    });
    setUploadedAyat(
      uploadedAyat(
        quranSurah(110).ayahs.map(({ ayah_id: ayah, words }) => ({
          surah: 110,
          ayah,
          durationMs: 1000,
          audioFile: "synthetic.mp3",
          words: words.map(() => ({ startMs: 0, endMs: 1 })),
        })),
      ),
    );
    await PlanetOrder.create({
      planet: "quran",
      items: ["114", "110", "1"],
      updatedBy: admin.id,
    });
    const { surahs } = (await list()).json;
    assert.deepEqual(
      surahs.map(({ surah }) => surah),
      [114, 110, 1, 108, 112, 113],
    );
    assert.equal((await mark(110)).status, 200);
    assert.equal((await progress()).surahsMemorized, 1);
  });

  it("is not for an Arabic teacher, another teacher or the parent", async () => {
    const stranger = await makeStaff("teacher");
    assert.equal((await mark(108, true, stranger)).status, 404);
    assert.equal((await list(stranger)).status, 404);
    assert.equal((await mark(108, true, parent)).status, 403);

    await TeacherProfile.create({ teacherId: teacher.id, subjects: ["arabic"] });
    const refused = await mark(108);
    assert.deepEqual([refused.status, refused.json.error], [403, "not_quran_teacher"]);
    assert.equal((await list()).status, 403);
    assert.equal((await progress()).surahsMemorized, 0);
  });

  it("refuses a surah the app does not have, and a wrong body", async () => {
    assert.equal((await mark(2)).status, 404);
    assert.equal((await mark("nope")).status, 404);
    assert.equal((await mark(108, "yes")).status, 400);
  });

  it("tells the parent who reviews the recitations, and nobody without a teacher", async () => {
    assert.equal((await progress()).reviewer.id, teacher.id);
    await TeacherProfile.create({ teacherId: teacher.id, subjects: ["arabic"] });
    assert.equal((await progress()).reviewer, null);
  });

  it("does not show the marks with the child's own details", async () => {
    await mark(108);
    const res = await api(`/children/${child.id}`, { token: parent.token });
    assert.ok(!JSON.stringify(res.json).includes("memorizedSurahs"));
  });
});
