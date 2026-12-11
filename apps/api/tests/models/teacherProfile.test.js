// The teacher's profile model (FE-08): the last line of defence, whatever route or script writes it
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import TeacherProfile, { PROFILE_LIMITS } from "../../src/Models/TeacherProfile.js";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../helpers/db.js";

const newId = () => new mongoose.Types.ObjectId();
const job = (fields) => ({
  title: "Quran teacher",
  organization: "Al-Noor School",
  from: "2020-09",
  ...fields,
});
const certificate = (fields) => ({
  name: "Ijazah in Hafs",
  institution: "Amman centre",
  year: 2019,
  subjects: ["quran"],
  ...fields,
});
const thisYear = new Date().getUTCFullYear();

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
      nationality: "JO",
      yearsOfExperience: 8,
      subjects: ["quran", "arabic"],
      experiences: [
        job({ location: "  Amman ", current: true, taught: "Tajweed" }),
        job({ from: "2018-01", to: "2020-08" }),
      ],
      qualifications: [certificate({ subjects: ["quran", "arabic"] })],
    });
    assert.equal(saved.experiences[0].location, "Amman");
    assert.equal(saved.experiences[1].taught, "");
    assert.equal(saved.experiences[0].to, null);

    const empty = await TeacherProfile.create({ teacherId: newId() });
    assert.equal(empty.yearsOfExperience, null);
    assert.deepEqual(empty.subjects, []);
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
    assert.deepEqual(await refused({ subjects: ["quran", "quran"] }), ["subjects"]);
    assert.deepEqual(await refused({ subjects: ["math"] }), ["subjects.0"]);
  });

  it("takes whole years of experience from 0 to 60", async () => {
    assert.deepEqual(await refused({ yearsOfExperience: 0 }), []);
    assert.deepEqual(await refused({ yearsOfExperience: -1 }), ["yearsOfExperience"]);
    assert.deepEqual(await refused({ yearsOfExperience: 61 }), ["yearsOfExperience"]);
    assert.deepEqual(await refused({ yearsOfExperience: 2.5 }), ["yearsOfExperience"]);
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
    assert.deepEqual(
      await refused({ experiences: [job({ organization: undefined, current: true })] }),
      ["experiences.0.organization"],
    );
  });

  it("needs a qualification's year in the past and at least one subject", async () => {
    assert.deepEqual(await refused({ qualifications: [certificate({ year: thisYear })] }), []);
    for (const year of [PROFILE_LIMITS.earliestYear - 1, thisYear + 1, 2019.5]) {
      assert.deepEqual(await refused({ qualifications: [certificate({ year })] }), [
        "qualifications.0.year",
      ]);
    }
    assert.deepEqual(await refused({ qualifications: [certificate({ subjects: [] })] }), [
      "qualifications.0.subjects",
    ]);
    assert.deepEqual(
      await refused({ qualifications: [certificate({ subjects: ["arabic", "arabic"] })] }),
      ["qualifications.0.subjects"],
    );
  });

  it("refuses more than the limits", async () => {
    const many = (count, item) => Array.from({ length: count }, () => item);
    assert.deepEqual(
      await refused({ experiences: many(PROFILE_LIMITS.experiences + 1, job({ current: true })) }),
      ["experiences"],
    );
    assert.deepEqual(
      await refused({ qualifications: many(PROFILE_LIMITS.qualifications + 1, certificate({})) }),
      ["qualifications"],
    );
    assert.deepEqual(
      await refused({
        experiences: [job({ current: true, taught: "x".repeat(PROFILE_LIMITS.taught + 1) })],
      }),
      ["experiences.0.taught"],
    );
  });

  it("keeps the nationality as a short code", async () => {
    assert.deepEqual(await refused({ nationality: "Jordan" }), ["nationality"]);
    assert.deepEqual(await refused({ nationality: "jo" }), ["nationality"]);
  });
});
