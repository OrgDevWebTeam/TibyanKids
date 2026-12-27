// "My students" and the parents' newest messages on the teacher's home (FE-08)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import { setStartingLevel } from "../../../src/features/progress/services/childLevel.js";
import Child from "../../../src/features/children/models/Child.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import QuranSession from "../../../src/features/quran/models/QuranSession.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherMessage from "../../../src/features/teaching/models/TeacherMessage.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";

const id = () => new mongoose.Types.ObjectId();
const at = (hour) => new Date(Date.UTC(2026, 11, 1, hour));

describe("the teacher's students and replies (FE-08)", () => {
  let admin;
  let teacher;
  let otherTeacher;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [
      QuranAttempt,
      QuranSession,
      TeacherAssignment,
      TeacherMessage,
      TeacherNote,
    ]) {
      await Model.deleteMany({});
    }
    teacher = await makeStaff("teacher");
    otherTeacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await activeChild(parent);
    await assign(teacher, child);
  });

  const consent = (owner, c, status) =>
    api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: c.id, status, policyVersion: "v1" },
    });
  async function activeChild(owner) {
    const made = await createChild(owner.token);
    await consent(owner, made, "granted");
    return made;
  }
  const assign = async (who, c) => {
    const res = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: who.id, childId: c.id },
    });
    assert.equal(res.status, 201);
  };

  it("shares one teacher-assigned level across the roster, child profile and rewards", async () => {
    const path = "/teacher/children/" + child.id + "/level";
    const set = (token, level) => api(path, { method: "PATCH", token, body: { level } });
    const qr = await api("/children/" + child.id + "/child-login", {
      method: "POST",
      token: parent.token,
    });
    const auth = await api("/auth/child-login", { method: "POST", body: { code: qr.json.code } });
    assert.equal(auth.status, 200);
    const token = auth.json.token;
    assert.equal((await set(otherTeacher.token, "advanced")).status, 404);
    assert.equal((await set(teacher.token, "expert")).status, 400);
    await Child.updateOne({ _id: child.id }, { $unset: { arabicLevel: 1, quranLevel: 1 } });
    await api("/children/" + child.id + "/rewards", { token });
    assert.equal((await Child.findById(child.id)).level, null);
    const sibling = await activeChild(parent);
    assert.equal((await api("/children/" + sibling.id, { token })).status, 403);
    for (const level of ["beginner", "intermediate", "advanced"]) {
      const result = await set(teacher.token, level);
      assert.equal(result.status, 200);
      assert.equal(result.json.level, level);
      const list = await api("/teacher/children", { token: teacher.token });
      assert.equal(list.json.children[0].level, level);
      const profile = await api("/children/" + child.id, { token });
      assert.equal(profile.json.child.level, level);
      const rewards = await api("/children/" + child.id + "/rewards", { token });
      assert.equal(rewards.json.rewards.level.name, level);
    }
    for (const denied of [token, parent.token, admin.token])
      assert.equal((await set(denied, "beginner")).status, 403);
    const events = await AuditEvent.find({ action: "child.level_assigned", targetId: child.id });
    assert.equal(events.length, 3);
    assert.ok(events.every((event) => String(event.actorId) === teacher.id && event.createdAt));
    await Child.updateOne({ _id: child.id }, { $set: { arabicLevel: 0, quranLevel: 1 } });
    await setStartingLevel(child.id);
    assert.equal((await Child.findById(child.id)).level, "advanced");
  });

  /** What belongs to a child, written directly. */
  const save = async (Model, fields, c = child) => {
    const { _id, familyId } = await Child.findById(c.id).lean();
    await Model.collection.insertOne({ childId: _id, familyId, ...fields });
  };
  const session = (surah, currentAyah, hour, c) =>
    save(
      QuranSession,
      { surah, currentAyah, status: "completed", createdAt: at(hour), endedAt: at(hour) },
      c,
    );
  const attempt = (surah, ayah, decision, hour, more = {}) =>
    save(QuranAttempt, {
      surah,
      ayah,
      clientAttemptId: randomUUID(),
      result: { decision, findings: [] },
      createdAt: at(hour),
      ...more,
    });
  const review = (ayah, decision, hour, more = {}) =>
    save(TeacherNote, {
      sessionId: id(),
      source: "uncertain_ayah",
      surah: 112,
      ayah,
      attemptId: id(),
      status: "closed",
      decision,
      decidedAt: at(hour),
      ...more,
    });

  describe("GET /teacher/children", () => {
    const students = async (who = teacher) =>
      (await api("/teacher/children", { token: who.token })).json.children;

    it("a child who has not started has nothing yet", async () => {
      const [mine] = await students();
      assert.deepEqual([mine.current, mine.lastReview, mine.messagesSent], [null, null, 0]);
    });

    it("shows the same place as the parent's Quran progress", async () => {
      const parentSees = async () => {
        const { progress } = (await api(`/children/${child.id}/quran-progress`, parent)).json;
        return { surah: progress.current.surah, ayah: progress.current.ayah };
      };
      const teacherSees = async () => {
        const { surah, ayah } = (await students())[0].current;
        return { surah, ayah };
      };

      await session(114, 2, 8);
      await session(112, 3, 9);
      assert.deepEqual(await teacherSees(), { surah: 112, ayah: 3 });
      assert.deepEqual(await teacherSees(), await parentSees());
      assert.deepEqual(Object.keys((await students())[0].current.name).sort(), ["ar", "en"]);

      // A newer attempt outside a session moves the child on
      await attempt(113, 1, "accepted", 10);
      assert.deepEqual(await teacherSees(), { surah: 113, ayah: 2 });
      assert.deepEqual(await teacherSees(), await parentSees());

      // One the teacher could not judge does not count
      await attempt(114, 4, "uncertain", 11, { teacherDecision: "poor_audio" });
      assert.deepEqual(await teacherSees(), { surah: 113, ayah: 2 });
      assert.deepEqual(await teacherSees(), await parentSees());
    });

    it("shows the newest review of a recitation, without the comment", async () => {
      await review(1, "correct", 8);
      await review(2, "needs_practice", 9, { comment: "for the parent" });
      // Not reviews of a recitation, or not decided
      await review(3, "noted", 10, { source: "incomplete_session", attemptId: null });
      await review(4, null, 11, { status: "open", decidedAt: null });

      const [mine] = await students();
      const { name, ...rest } = mine.lastReview;
      assert.ok(name.en && name.ar);
      assert.deepEqual(rest, {
        surah: 112,
        ayah: 2,
        decision: "needs_practice",
        reviewedAt: at(9).toISOString(),
      });
    });

    it("counts only this teacher's own messages, and keeps the children apart", async () => {
      const second = await activeChild(parent);
      await assign(teacher, second);
      await assign(otherTeacher, child);
      const say = (who, c, from) =>
        save(
          TeacherMessage,
          { teacherId: new mongoose.Types.ObjectId(String(who.id)), from, text: "x" },
          c,
        );
      await say(teacher, child, "teacher");
      await say(teacher, child, "teacher");
      await say(teacher, child, "parent");
      await say(otherTeacher, child, "teacher");
      await say(teacher, second, "teacher");
      await session(114, 1, 8, second);

      const mine = new Map((await students()).map((c) => [c.id, c]));
      assert.equal(mine.get(child.id).messagesSent, 2);
      assert.equal(mine.get(child.id).current, null);
      assert.equal(mine.get(second.id).messagesSent, 1);
      assert.equal(mine.get(second.id).current.surah, 114);
      assert.equal((await students(otherTeacher))[0].messagesSent, 1);
    });
  });

  describe("GET /teacher/messages", () => {
    const write = async (text, c = child, who = teacher, owner = parent) => {
      const res = await api(`/children/${c.id}/teachers/${who.id}/messages`, {
        method: "POST",
        token: owner.token,
        body: { text },
      });
      assert.equal(res.status, 201);
      return res.json.message;
    };
    const answer = (text) =>
      api(`/teacher/children/${child.id}/messages`, {
        method: "POST",
        token: teacher.token,
        body: { text },
      });
    const replies = async (who = teacher) =>
      (await api("/teacher/messages", { token: who.token })).json;

    it("gives the newest message of each parent, the newest first", async () => {
      assert.deepEqual(await replies(), { status: "success", unread: 0, replies: [] });

      const otherParent = await registerParent();
      const second = await activeChild(otherParent);
      await assign(teacher, second);
      await write("one");
      await write("from another family", second, teacher, otherParent);
      const newest = await write("two");
      // The teacher's own message is not a reply, and does not mark the parent's as read
      await answer("mine");

      const got = await replies();
      assert.equal(got.unread, 3);
      assert.deepEqual(
        got.replies.map((r) => [r.child.id, r.unread, r.message.text]),
        [
          [child.id, 2, "two"],
          [second.id, 1, "from another family"],
        ],
      );
      assert.equal(got.replies[0].child.dateOfBirth, undefined);

      // Read: still in the list, no longer unread
      await api(`/teacher/children/${child.id}/messages/read`, {
        method: "PATCH",
        token: teacher.token,
        body: { lastMessageId: newest.id },
      });
      const after = await replies();
      assert.equal(after.unread, 1);
      assert.deepEqual([after.replies[0].unread, after.replies[0].message.text], [0, "two"]);
      assert.ok(after.replies[0].message.readAt);
    });

    it("never shows another teacher's conversation", async () => {
      await assign(otherTeacher, child);
      await write("for the first teacher");
      assert.equal((await replies(otherTeacher)).replies.length, 0);
    });

    it("hides the conversation when the consent is withdrawn or the assignment ends", async () => {
      await write("hello");
      await consent(parent, child, "withdrawn");
      assert.deepEqual((await replies()).replies, []);
      assert.equal((await replies()).unread, 0);

      await consent(parent, child, "granted");
      await TeacherAssignment.updateMany({}, { $set: { status: "revoked" } });
      assert.deepEqual((await replies()).replies, []);
    });

    it("gives at most 20, and counts the unread of all of them", async () => {
      for (let i = 0; i < 21; i += 1) {
        const c = i === 0 ? child : await activeChild(await registerParent());
        if (i > 0) await assign(teacher, c);
        await save(
          TeacherMessage,
          {
            teacherId: new mongoose.Types.ObjectId(String(teacher.id)),
            from: "parent",
            text: String(i),
            readAt: null,
          },
          c,
        );
      }
      const got = await replies();
      assert.equal(got.replies.length, 20);
      assert.equal(got.unread, 21);
    });

    it("is for teachers only", async () => {
      assert.equal((await api("/teacher/messages", { token: parent.token })).status, 403);
      assert.equal((await api("/teacher/messages", { token: admin.token })).status, 403);
      assert.equal((await api("/teacher/messages")).status, 401);
    });
  });
});
