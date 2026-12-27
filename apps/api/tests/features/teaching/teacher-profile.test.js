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
} from "../../helpers/api.js";
import Booking from "../../../src/features/teaching/models/Booking.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherAvailability from "../../../src/features/teaching/models/TeacherAvailability.js";
import TeacherProfile from "../../../src/features/teaching/models/TeacherProfile.js";
import User from "../../../src/features/accounts/models/User.js";
import { addDays, dayOf } from "../../../src/shared/days.js";
import { weekdayOf } from "../../../src/features/tasks/services/planDay.js";

const FULL_PROFILE = {
  name: "  Ahmad Saleh ",
  honorific: "ustadh",
  nationality: "jo",
  city: " Irbid ",
  country: "jo",
  background: "Teaches children with short, playful lessons.",
  ageBands: ["9-11", "6-8"],
  teaches: { quran: "Tajweed basics and short surahs", arabic: "" },
  yearsOfExperience: 8,
  subjects: ["quran", "arabic"],
  experiences: [
    {
      title: "Quran teacher",
      organization: "Al-Noor School",
      location: "Amman, Jordan",
      from: "2020-09",
      current: true,
      taught: "Tajweed and memorisation for ages 6-10",
    },
    { title: "Arabic tutor", organization: "Online", from: "2018-01", to: "2020-08" },
  ],
  qualifications: [{ name: "Ijazah in Hafs", institution: "Amman centre", year: 2019 }],
};

// Exactly the fields a profile shows, to the teacher and to a parent
const PROFILE_KEYS = [
  "ageBands",
  "background",
  "city",
  "country",
  "experiences",
  "hasPhoto",
  "honorific",
  "id",
  "name",
  "nationality",
  "qualifications",
  "subjects",
  "teaches",
  "updatedAt",
  "yearsOfExperience",
];

// What a teacher has in the list of a child's teachers
const CARD_KEYS = [
  "ageBands",
  "busySlots",
  "city",
  "country",
  "freeSlots",
  "hasPhoto",
  "honorific",
  "id",
  "name",
  "nationality",
  "subjects",
  "taken",
  "timeZone",
  "windows",
  "yearsOfExperience",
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
  const nameOf = async (who) => (await User.findById(who.id).lean()).name;

  describe("the teacher's own profile", () => {
    it("is empty before the first save, with the teacher's name", async () => {
      const res = await mine();
      assert.equal(res.status, 200);
      const { profile } = res.json;
      assert.deepEqual(Object.keys(profile).sort(), PROFILE_KEYS);
      assert.equal(profile.id, teacher.id);
      assert.equal(profile.name, "teacher");
      assert.equal(profile.yearsOfExperience, null);
      assert.deepEqual(profile.experiences, []);
      assert.equal(profile.updatedAt, null);
    });

    it("saves the whole profile, cleaned, and shows it back", async () => {
      const saved = await save(FULL_PROFILE);
      assert.equal(saved.status, 200);
      const { profile } = saved.json;
      assert.equal(profile.name, "Ahmad Saleh");
      assert.equal(profile.nationality, "JO");
      assert.deepEqual([profile.city, profile.country], ["Irbid", "JO"]);
      assert.deepEqual(profile.ageBands, ["6-8", "9-11"]);
      assert.deepEqual(profile.teaches, FULL_PROFILE.teaches);
      assert.equal(profile.yearsOfExperience, 8);
      assert.deepEqual(profile.subjects, ["quran", "arabic"]);
      assert.deepEqual(profile.experiences[0], { ...FULL_PROFILE.experiences[0], to: null });
      assert.deepEqual(profile.experiences[1], {
        ...FULL_PROFILE.experiences[1],
        location: "",
        current: false,
        taught: "",
      });
      assert.deepEqual(profile.qualifications, FULL_PROFILE.qualifications);
      assert.ok(profile.updatedAt);
      assert.deepEqual((await mine()).json.profile, profile);
    });

    it("saves the name on the teacher's account", async () => {
      await save(FULL_PROFILE);
      assert.equal(await nameOf(teacher), "Ahmad Saleh");
    });

    it("clears what the new profile leaves out, but always needs a name", async () => {
      await save(FULL_PROFILE);
      const res = await save({ name: "Ahmad" });
      assert.equal(res.status, 200);
      assert.equal(res.json.profile.nationality, null);
      assert.equal(res.json.profile.yearsOfExperience, null);
      assert.deepEqual(res.json.profile.experiences, []);
      assert.equal(await TeacherProfile.countDocuments(), 1);

      assert.equal((await save({ yearsOfExperience: 3 })).status, 400);
      assert.equal((await save({ name: "   " })).status, 400);
      assert.equal(await nameOf(teacher), "Ahmad");
    });

    it("changes neither the name nor the profile when saving the profile fails", async () => {
      await save(FULL_PROFILE);
      const before = await TeacherProfile.findOne().lean();
      // The profile write fails after the name was written: both are undone
      const original = TeacherProfile.findOneAndUpdate;
      TeacherProfile.findOneAndUpdate = () => {
        throw new Error("Simulated failure");
      };
      try {
        const res = await save({ ...FULL_PROFILE, name: "New name", yearsOfExperience: 3 });
        assert.equal(res.status, 500);
      } finally {
        TeacherProfile.findOneAndUpdate = original;
      }
      assert.equal(await nameOf(teacher), "Ahmad Saleh");
      assert.deepEqual(await TeacherProfile.findOne().lean(), before);
    });

    it("only ever reads and changes the teacher's own profile", async () => {
      await save(FULL_PROFILE);
      await save({ name: "Other", yearsOfExperience: 2 }, otherTeacher);
      assert.equal((await mine()).json.profile.yearsOfExperience, 8);
      assert.equal((await mine(otherTeacher)).json.profile.yearsOfExperience, 2);
      assert.equal(await nameOf(teacher), "Ahmad Saleh");
      const profiles = await TeacherProfile.find().lean();
      assert.deepEqual(
        profiles.map((profile) => String(profile.teacherId)).sort(),
        [teacher.id, otherTeacher.id].sort(),
      );
    });

    it("refuses unknown fields and anything that is not plain data", async () => {
      await save(FULL_PROFILE);
      for (const body of [
        { ...FULL_PROFILE, teacherId: otherTeacher.id },
        { ...FULL_PROFILE, $set: { name: "x" } },
        { ...FULL_PROFILE, name: { $gt: "" } },
        { ...FULL_PROFILE, bio: "Removed field" },
        { ...FULL_PROFILE, experiences: [{ ...FULL_PROFILE.experiences[0], salary: 5 }] },
        { ...FULL_PROFILE, nationality: "Jordan" },
        { ...FULL_PROFILE, honorific: "Dr" },
        { ...FULL_PROFILE, ageBands: ["6-8", "6-8"] },
        { ...FULL_PROFILE, ageBands: ["3-5"] },
        { ...FULL_PROFILE, background: "x".repeat(501) },
        { ...FULL_PROFILE, teaches: { quran: "", maths: "Sums" } },
        { ...FULL_PROFILE, subjects: ["quran", "quran"] },
        { ...FULL_PROFILE, yearsOfExperience: 2.5 },
        {
          ...FULL_PROFILE,
          qualifications: [{ ...FULL_PROFILE.qualifications[0], year: 2999 }],
        },
        {
          ...FULL_PROFILE,
          qualifications: [{ ...FULL_PROFILE.qualifications[0], subjects: ["quran"] }],
        },
      ]) {
        assert.equal((await save(body)).status, 400, JSON.stringify(body).slice(0, 80));
      }
      // Nothing changed
      assert.equal((await mine()).json.profile.yearsOfExperience, 8);
    });

    it("takes the fullest Arabic profile, but not a huge body", async () => {
      // Arabic letters take 2 bytes each
      const arabic = (length) => "م".repeat(length);
      const fullest = {
        name: arabic(80),
        nationality: "JO",
        yearsOfExperience: 60,
        city: arabic(100),
        background: arabic(500),
        teaches: { quran: arabic(200), arabic: arabic(200) },
        subjects: ["quran", "arabic"],
        experiences: Array.from({ length: 20 }, () => ({
          title: arabic(100),
          organization: arabic(100),
          location: arabic(100),
          from: "2020-01",
          current: true,
          taught: arabic(200),
        })),
        qualifications: Array.from({ length: 20 }, () => ({
          name: arabic(100),
          institution: arabic(100),
          year: 2019,
        })),
      };
      // About 31 KB: over the 10 KB of other routes, inside this route's 48 KB
      assert.ok(Buffer.byteLength(JSON.stringify(fullest)) > 30 * 1024);
      assert.equal((await save(fullest)).status, 200);
      assert.equal((await save({ name: arabic(30000) })).status, 413);
    });

    it("is for teachers only", async () => {
      assert.equal((await mine(parent)).status, 403);
      assert.equal((await save({ name: "x" }, parent)).status, 403);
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

    it("gives the details of each teacher's card in the list, and nothing more", async () => {
      await assign(otherTeacher, child);
      await save(FULL_PROFILE);

      const res = await api(`/children/${child.id}/teachers`, { token: parent.token });
      assert.equal(res.status, 200);
      const cardOf = ({ id }) => res.json.teachers.find((shown) => shown.id === String(id));

      const card = cardOf(teacher);
      assert.equal(card.name, "Ahmad Saleh");
      assert.equal(card.nationality, "JO");
      assert.equal(card.yearsOfExperience, 8);
      assert.deepEqual([card.city, card.ageBands], ["Irbid", ["6-8", "9-11"]]);
      assert.deepEqual(card.subjects, ["quran", "arabic"]);
      // The whole profile is read one teacher at a time
      assert.deepEqual(Object.keys(card).sort(), CARD_KEYS);

      // No profile saved yet: never another teacher's details
      const empty = cardOf(otherTeacher);
      assert.equal(empty.nationality, null);
      assert.equal(empty.yearsOfExperience, null);
      assert.deepEqual([empty.city, empty.ageBands], ["", []]);
      assert.deepEqual(empty.subjects, []);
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
        timeZone: "UTC",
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
