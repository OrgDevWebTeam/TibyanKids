// The teacher's profile model (FE-08): the last line of defence, whatever route or script writes it
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import TeacherProfile, { PROFILE_LIMITS } from "../../src/Models/TeacherProfile.js";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/db.js";

const newId = () => new mongoose.Types.ObjectId();
const job = (fields) => ({
  title: "Quran teacher",
  place: "Amman centre",
  from: "2020-09",
  ...fields,
});

/** The paths the model refuses for these fields, or [] when it accepts them. */
async function refused(fields) {
  try {
    await new TeacherProfile({ teacherId: newId(), ...fields }).validate();
    return [];
  } catch (error) {
    return Object.keys(error.errors);
  }
}

describe("the teacher profile model", () => {
  before(async () => {
    await connectTestDb();
    await TeacherProfile.init(); // the unique index must exist before the tests
  });
  after(disconnectTestDb);
  beforeEach(clearTestDb);

  it("saves a full profile, trimmed, and an empty one", async () => {
    const saved = await TeacherProfile.create({
      teacherId: newId(),
      city: "  Amman ",
      country: "JO",
      nationality: "JO",
      languages: ["ar", "en"],
      subjects: [{ subject: "quran", description: "Tajweed" }, { subject: "arabic" }],
      bio: "Teaching children for ten years",
      experiences: [job({ current: true }), job({ from: "2018-01", to: "2020-08" })],
      qualifications: [{ name: "Ijazah in Hafs", institution: "Amman centre" }],
    });
    assert.equal(saved.city, "Amman");
    assert.equal(saved.subjects[1].description, "");
    assert.equal(saved.experiences[0].to, null);

    const empty = await TeacherProfile.create({ teacherId: newId() });
    assert.equal(empty.bio, "");
    assert.deepEqual(empty.languages, []);
  });

  it("keeps one profile per teacher, always the same teacher's", async () => {
    const teacherId = newId();
    const profile = await TeacherProfile.create({ teacherId });
    await assert.rejects(TeacherProfile.create({ teacherId }), { code: 11000 });

    profile.teacherId = newId();
    await profile.save();
    assert.equal(String((await TeacherProfile.findById(profile._id)).teacherId), String(teacherId));
  });

  it("takes each subject once, and only Quran or Arabic", async () => {
    assert.deepEqual(await refused({ subjects: [{ subject: "quran" }, { subject: "quran" }] }), [
      "subjects",
    ]);
    assert.deepEqual(await refused({ subjects: [{ subject: "math" }] }), ["subjects.0.subject"]);
  });

  it("needs an experience to end after it starts, or to be current", async () => {
    assert.deepEqual(await refused({ experiences: [job({ to: "2019-01" })] }), ["experiences"]);
    assert.deepEqual(await refused({ experiences: [job({ to: "2021-01", current: true })] }), [
      "experiences",
    ]);
    assert.deepEqual(await refused({ experiences: [job({})] }), ["experiences"]);
    assert.deepEqual(await refused({ experiences: [job({ from: "2022-13", current: true })] }), [
      "experiences.0.from",
    ]);
    assert.deepEqual(await refused({ experiences: [job({ to: "2020-09" })] }), []);
  });

  it("refuses more than the limits", async () => {
    const many = (count, item) => Array.from({ length: count }, () => item);
    assert.deepEqual(await refused({ languages: ["ar", "en", "fr", "de", "tr", "ur"] }), [
      "languages",
    ]);
    assert.deepEqual(
      await refused({ experiences: many(PROFILE_LIMITS.experiences + 1, job({ current: true })) }),
      ["experiences"],
    );
    assert.deepEqual(
      await refused({
        qualifications: many(PROFILE_LIMITS.qualifications + 1, { name: "a", institution: "b" }),
      }),
      ["qualifications"],
    );
    assert.deepEqual(await refused({ bio: "x".repeat(PROFILE_LIMITS.bio + 1) }), ["bio"]);
  });

  it("keeps countries and languages as short codes", async () => {
    assert.deepEqual(await refused({ country: "Jordan" }), ["country"]);
    assert.deepEqual(await refused({ nationality: "jo" }), ["nationality"]);
    assert.deepEqual(await refused({ languages: ["Arabic"] }), ["languages.0"]);
  });
});
