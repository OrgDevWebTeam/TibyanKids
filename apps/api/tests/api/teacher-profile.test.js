// The teacher's profile (FE-08): the teacher saves the whole profile, and a parent reads the profile
// of their child's assigned teachers before booking, with the soonest free slot.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../helpers/api.js";
import Booking from "../../src/Models/Booking.js";
import TeacherAssignment from "../../src/Models/TeacherAssignment.js";
import TeacherAvailability from "../../src/Models/TeacherAvailability.js";
import TeacherProfile from "../../src/Models/TeacherProfile.js";
import User from "../../src/Models/User.js";
import { addDays, dayOf } from "../../src/summaries/days.js";
import { weekdayOf } from "../../src/planner/planDay.js";

const FULL_PROFILE = {
  city: "  Amman ",
  country: "jo",
  nationality: "JO",
  languages: ["AR", "en"],
  subjects: [{ subject: "quran", description: "Tajweed for beginners" }],
  bio: "Teaching children for ten years",
  experiences: [
    { title: "Quran teacher", place: "Amman centre", from: "2020-09", current: true },
    { title: "Arabic tutor", place: "Online", from: "2018-01", to: "2020-08" },
  ],
  qualifications: [{ name: "Ijazah in Hafs", institution: "Amman centre" }],
};

// Exactly the fields a profile shows, to the teacher and to a parent
const PROFILE_KEYS = [
  "bio",
  "city",
  "country",
  "experiences",
  "id",
  "languages",
  "name",
  "nationality",
  "qualifications",
  "subjects",
  "timeZone",
  "updatedAt",
];

describe("the teacher's profile", () => {
  let admin;
  let teacher;
  let otherTeacher;
  let parent;
  let otherParent;
  let child;
  let assignment;

  before(async () => {
    await startTestApp();
    for (const Model of [Booking, TeacherAssignment, TeacherAvailability, TeacherProfile]) {
      await Model.init();
    }
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [Booking, TeacherAssignment, TeacherAvailability, TeacherProfile]) {
      await Model.deleteMany({});
    }
    teacher = await makeStaff("teacher");
    otherTeacher = await makeStaff("teacher");
    parent = await registerParent();
    otherParent = await registerParent();
    child = await activeChild(parent);
    assignment = await assign(teacher, child);
  });

  async function activeChild(owner) {
    const made = await createChild(owner.token);
    const res = await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(res.status, 201);
    return made;
  }

  async function assign(who, toChild) {
    const res = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: who.id, childId: toChild.id },
    });
    assert.equal(res.status, 201);
    return res.json.assignment;
  }

  const mine = (who = teacher) => api("/teacher/profile", { token: who.token });
  const save = (body, who = teacher) =>
    api("/teacher/profile", { method: "PUT", token: who.token, body });
  const asParent = (teacherId = teacher.id, ofChild = child, who = parent) =>
    api(`/children/${ofChild.id}/teachers/${teacherId}/profile`, { token: who.token });

  describe("the teacher's own profile", () => {
    it("is empty before the first save, with the teacher's name", async () => {
      const res = await mine();
      assert.equal(res.status, 200);
      const { profile } = res.json;
      assert.deepEqual(Object.keys(profile).sort(), PROFILE_KEYS);
      assert.equal(profile.id, teacher.id);
      assert.equal(profile.name, "teacher");
      assert.equal(profile.bio, "");
      assert.deepEqual(profile.experiences, []);
      assert.equal(profile.updatedAt, null);
    });

    it("saves the whole profile, cleaned, and shows it back", async () => {
      const saved = await save(FULL_PROFILE);
      assert.equal(saved.status, 200);
      const { profile } = saved.json;
      assert.equal(profile.city, "Amman");
      assert.equal(profile.country, "JO");
      assert.deepEqual(profile.languages, ["ar", "en"]);
      assert.deepEqual(profile.experiences[0], {
        title: "Quran teacher",
        place: "Amman centre",
        from: "2020-09",
        to: null,
        current: true,
      });
      assert.ok(profile.updatedAt);
      assert.deepEqual((await mine()).json.profile, profile);
    });

    it("clears what the new profile leaves out, and keeps one profile", async () => {
      await save(FULL_PROFILE);
      const res = await save({ bio: "Only a bio now" });
      assert.equal(res.status, 200);
      assert.equal(res.json.profile.bio, "Only a bio now");
      assert.equal(res.json.profile.city, "");
      assert.equal(res.json.profile.country, null);
      assert.deepEqual(res.json.profile.experiences, []);
      assert.equal(await TeacherProfile.countDocuments(), 1);
    });

    it("only ever reads and changes the teacher's own profile", async () => {
      await save(FULL_PROFILE);
      await save({ bio: "The other teacher" }, otherTeacher);
      assert.equal((await mine()).json.profile.bio, FULL_PROFILE.bio);
      assert.equal((await mine(otherTeacher)).json.profile.bio, "The other teacher");
      const profiles = await TeacherProfile.find().lean();
      assert.deepEqual(
        profiles.map((profile) => String(profile.teacherId)).sort(),
        [teacher.id, otherTeacher.id].sort(),
      );
    });

    it("refuses unknown fields and anything that is not plain data", async () => {
      await save(FULL_PROFILE);
      for (const body of [
        { teacherId: otherTeacher.id },
        { $set: { bio: "x" } },
        { city: { $gt: "" } },
        { experiences: [{ ...FULL_PROFILE.experiences[0], salary: 5 }] },
        { country: "Jordan" },
        { subjects: [{ subject: "quran" }, { subject: "quran" }] },
      ]) {
        assert.equal((await save(body)).status, 400, JSON.stringify(body));
      }
      // Nothing changed
      assert.equal((await mine()).json.profile.city, "Amman");
    });

    it("takes a full Arabic profile over 10 KB, but not a huge body", async () => {
      // Arabic letters take 2 bytes each
      const arabic = (length) => "م".repeat(length);
      const big = {
        bio: arabic(1000),
        subjects: [
          { subject: "quran", description: arabic(300) },
          { subject: "arabic", description: arabic(300) },
        ],
        experiences: Array.from({ length: 20 }, () => ({
          title: arabic(100),
          place: arabic(100),
          from: "2020-01",
          current: true,
        })),
      };
      assert.ok(Buffer.byteLength(JSON.stringify(big)) > 10 * 1024);
      assert.equal((await save(big)).status, 200);
      assert.equal((await save({ bio: arabic(20000) })).status, 413);
    });

    it("is for teachers only", async () => {
      assert.equal((await mine(parent)).status, 403);
      assert.equal((await save({ bio: "x" }, parent)).status, 403);
      assert.equal((await api("/teacher/profile")).status, 401);
    });
  });

  describe("what a parent reads before booking", () => {
    it("shows the profile of the child's assigned teacher, and nothing more", async () => {
      await save(FULL_PROFILE);
      const res = await asParent();
      assert.equal(res.status, 200);
      const { nextFreeSlot, ...profile } = res.json.teacher;
      assert.deepEqual(Object.keys(profile).sort(), PROFILE_KEYS);
      assert.deepEqual(profile, (await mine()).json.profile);
      assert.equal(nextFreeSlot, null); // no hours yet
    });

    it("is not found for any other teacher", async () => {
      for (const teacherId of [otherTeacher.id, admin.id, "abc", "%24gt"]) {
        assert.equal((await asParent(teacherId)).status, 404, teacherId);
      }
    });

    it("is only for the parent's own child, with consent", async () => {
      const theirs = await activeChild(otherParent);
      await assign(teacher, theirs);
      assert.equal((await asParent(teacher.id, theirs)).status, 404);

      const noConsent = await createChild(parent.token);
      assert.equal((await asParent(teacher.id, noConsent)).status, 403);

      assert.equal((await asParent(teacher.id, child, teacher)).status, 403);
    });

    it("is gone once the assignment ends or the teacher is suspended", async () => {
      await User.updateOne({ _id: teacher.id }, { $set: { status: "suspended" } });
      assert.equal((await asParent()).status, 404);
      await User.updateOne({ _id: teacher.id }, { $set: { status: "active" } });
      assert.equal((await asParent()).status, 200);

      const ended = await api(`/admin/teacher-assignments/${assignment.id}/end`, {
        method: "PATCH",
        token: admin.token,
      });
      assert.equal(ended.status, 200);
      assert.equal((await asParent()).status, 404);
    });

    it("gives the soonest free slot, skipping the teacher's and the child's lessons", async () => {
      // Two days from now, so no slot passes while the test runs (the tests run in UTC)
      const day = addDays(dayOf(new Date(), "UTC"), 2);
      const weekday = weekdayOf(day);
      const windows = [{ weekday, start: "10:00", end: "11:30" }];
      for (const who of [teacher, otherTeacher]) {
        const res = await api("/teacher/availability", {
          method: "PUT",
          token: who.token,
          body: { windows },
        });
        assert.equal(res.status, 200);
      }
      await assign(otherTeacher, child);
      const book = async (who, start) => {
        const res = await api(`/children/${child.id}/bookings`, {
          method: "POST",
          token: parent.token,
          body: { teacherId: who.id, weekday, start },
        });
        assert.equal(res.status, 201);
      };
      const next = async () => (await asParent()).json.teacher.nextFreeSlot;

      assert.deepEqual(await next(), {
        weekday,
        start: "10:00",
        date: day,
        startsAt: `${day}T10:00:00.000Z`,
      });
      await book(teacher, "10:00");
      assert.equal((await next()).start, "10:30");
      // The child's lesson with another teacher takes that time too
      await book(otherTeacher, "10:30");
      assert.equal((await next()).start, "11:00");
      await book(teacher, "11:00");
      assert.equal(await next(), null);
    });
  });
});
