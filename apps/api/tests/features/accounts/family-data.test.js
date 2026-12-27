// A family's data (BE-13, SEC-015): the export, deleting a child and deleting the whole family.
// Synthetic data only. Records are written straight to the database, so no full flow is needed.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  apiRaw,
  registerParent,
  makeStaff,
  createChild,
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import AudioRecording from "../../../src/features/quran/models/AudioRecording.js";
import Child from "../../../src/features/children/models/Child.js";
import ConsentRecord from "../../../src/features/accounts/models/ConsentRecord.js";
import DailySummary from "../../../src/features/progress/models/DailySummary.js";
import Family from "../../../src/features/accounts/models/Family.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";
import User from "../../../src/features/accounts/models/User.js";
import WeeklyInsight from "../../../src/features/progress/models/WeeklyInsight.js";
import { CHILD_DATA } from "../../../src/features/accounts/services/childData.js";

const oid = (id) => new mongoose.Types.ObjectId(id);
const PASSWORD = "Password123!"; // the one registerParent uses

describe("family data: export and deletion (BE-13)", () => {
  let folder;
  let audioStorage;

  before(async () => {
    // Recordings need a key and a folder, set before the app starts
    folder = await mkdtemp(path.join(tmpdir(), "recordings-"));
    process.env.AUDIO_RETENTION_DAYS = "30";
    process.env.AUDIO_DIR = folder;
    process.env.AUDIO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    process.env.AUDIO_TOKEN_SECRET = randomBytes(32).toString("hex");
    await startTestApp();
    ({ audioStorage } = await import("../../../src/shared/storage/childRecordings.js"));
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  // A parent with one child ("Sara") and one record of each kind we care about
  async function makeFamily() {
    const parent = await registerParent();
    const child = await createChild(parent.token);
    const childId = oid(child.id);

    const storageKey = await audioStorage.save(Buffer.from("voice"));
    await AudioRecording.collection.insertOne({
      childId,
      attemptId: oid(),
      storageKey,
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    });
    await DailySummary.collection.insertOne({ childId, note: "synthetic" });
    await WeeklyInsight.collection.insertOne({
      childId,
      familyId: oid(parent.familyId),
      from: "2026-11-29",
      to: "2026-12-05",
      evidenceStatus: "limited",
    });
    await TeacherNote.collection.insertOne({
      childId,
      sessionId: oid(),
      source: "uncertain_ayah",
      ayah: 1,
      comment: `A comment about ${child.id}`,
    });
    await ConsentRecord.collection.insertOne({ childId, status: "granted" });
    await Notification.collection.insertOne({ userId: oid(parent.userId), childId: null });

    return { parent, child, childId, storageKey };
  }

  const fileExists = async (key) => (await audioStorage.list()).some((file) => file.key === key);

  describe("the list of child data", () => {
    it("has every model that holds a childId", async () => {
      // Load every model file, so mongoose knows them all
      const src = new URL("../../../src/", import.meta.url);
      const files = (await readdir(src, { recursive: true })).map((file) =>
        file.replaceAll("\\", "/"),
      );
      for (const file of files) {
        if (/models\/\w+\.js$/.test(file)) await import(new URL(file, src));
      }

      const withChildId = mongoose
        .modelNames()
        .filter((name) => mongoose.model(name).schema.path("childId"));
      const listed = CHILD_DATA.map(({ Model }) => Model.modelName);

      assert.deepEqual(listed.toSorted(), withChildId.toSorted());
    });
  });

  describe("GET /families/me/export", () => {
    it("gives the family's data as a file, without secrets", async () => {
      const { parent, child } = await makeFamily();
      const other = await makeFamily();

      const res = await apiRaw("/families/me/export", { token: parent.token });
      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-disposition"), /attachment/);

      const body = JSON.parse(res.text);
      assert.equal(body.children.length, 1);
      assert.equal(body.children[0]._id, child.id);
      assert.equal(Object.keys(body.data).length, CHILD_DATA.length);
      assert.equal(body.data.AudioRecording.length, 1);
      assert.equal(body.data.WeeklyInsight.length, 1);
      assert.equal(body.data.WeeklyInsight[0].childId, child.id);
      // The parent may have what a teacher wrote about their child
      assert.deepEqual(
        body.data.TeacherNote.map((note) => note.comment),
        [`A comment about ${child.id}`],
      );
      assert.equal(body.notifications.length, 1);

      for (const secret of [
        "passwordHash",
        "tokenVersion",
        "pinHash",
        "photoKey",
        "storageKey",
        "verificationCodeHash",
        "emailChange",
      ]) {
        assert.ok(!res.text.includes(secret), `${secret} must not be exported`);
      }
      assert.ok(!res.text.includes(other.child.id), "no other family's data");
      assert.equal(
        await AuditEvent.countDocuments({
          action: "family.data_exported",
          actorId: oid(parent.userId),
        }),
        1,
      );
    });

    it("is for parents only", async () => {
      const teacher = await makeStaff("teacher");
      assert.equal((await api("/families/me/export", { token: teacher.token })).status, 403);
      assert.equal((await api("/families/me/export")).status, 401);
    });
  });

  describe("DELETE /children/:id", () => {
    const del = (id, body, token) => api(`/children/${id}`, { method: "DELETE", token, body });

    it("needs the child's name", async () => {
      const { parent, child, childId } = await makeFamily();
      assert.equal((await del(child.id, undefined, parent.token)).status, 400);
      assert.equal((await del(child.id, { confirmName: "Wrong" }, parent.token)).status, 400);
      assert.equal(await Child.countDocuments({ _id: childId }), 1);
    });

    it("cannot delete another family's child", async () => {
      const { parent } = await makeFamily();
      const other = await makeFamily();
      const res = await del(other.child.id, { confirmName: "Sara" }, parent.token);
      assert.equal(res.status, 404);
      assert.equal(await Child.countDocuments({ _id: other.childId }), 1);
    });

    it("deletes the child, their records and files, and keeps the consent", async () => {
      const { parent, child, childId, storageKey } = await makeFamily();
      const sister = await createChild(parent.token, { name: "Huda" });
      // Archived first: an archived child can be deleted too
      await api(`/children/${child.id}/archive`, { method: "PATCH", token: parent.token });

      const res = await del(child.id, { confirmName: "Sara" }, parent.token);
      assert.equal(res.status, 200);

      assert.equal(await Child.countDocuments({ _id: childId }), 0);
      assert.equal(await DailySummary.countDocuments({ childId }), 0);
      assert.equal(await WeeklyInsight.countDocuments({ childId }), 0);
      assert.equal(await TeacherNote.countDocuments({ childId }), 0);
      assert.equal(await AudioRecording.countDocuments({ childId }), 0);
      assert.equal(await fileExists(storageKey), false);
      assert.equal(await ConsentRecord.countDocuments({ childId }), 1);
      assert.equal(await Child.countDocuments({ _id: oid(sister.id) }), 1);
      assert.equal(
        await AuditEvent.countDocuments({ action: "child.deleted", targetId: childId }),
        1,
      );
    });

    it("deletes nothing when a recording file cannot be removed", async (t) => {
      const { parent, child, childId } = await makeFamily();
      t.mock.method(audioStorage, "remove", async () => {
        throw new Error("disk error");
      });

      const res = await del(child.id, { confirmName: "Sara" }, parent.token);
      assert.equal(res.status, 503);
      assert.equal(await Child.countDocuments({ _id: childId }), 1);
      assert.equal(await DailySummary.countDocuments({ childId }), 1);
      assert.equal(await WeeklyInsight.countDocuments({ childId }), 1);
      assert.equal(
        await AuditEvent.countDocuments({ action: "child.deleted", targetId: childId }),
        0,
      );
    });
  });

  describe("DELETE /families/me", () => {
    const del = (body, token) => api("/families/me", { method: "DELETE", token, body });

    it("needs the right password", async () => {
      const { parent } = await makeFamily();
      assert.equal((await del(undefined, parent.token)).status, 400);
      assert.equal((await del({ password: "wrong" }, parent.token)).status, 403);
      assert.equal(await User.countDocuments({ _id: oid(parent.userId) }), 1);
    });

    it("deletes the account, the family and all the children's data", async () => {
      const { parent, childId, storageKey } = await makeFamily();
      const other = await makeFamily();

      const res = await del({ password: PASSWORD }, parent.token);
      assert.equal(res.status, 200);

      assert.equal(await User.countDocuments({ _id: oid(parent.userId) }), 0);
      assert.equal(await Family.countDocuments({ _id: oid(parent.familyId) }), 0);
      assert.equal(await Child.countDocuments({ familyId: oid(parent.familyId) }), 0);
      assert.equal(await DailySummary.countDocuments({ childId }), 0);
      assert.equal(await TeacherNote.countDocuments({ childId }), 0);
      assert.equal(await fileExists(storageKey), false);
      assert.equal(await Notification.countDocuments({ userId: oid(parent.userId) }), 0);
      assert.equal(await ConsentRecord.countDocuments({ childId }), 1);
      assert.equal(
        await AuditEvent.countDocuments({
          action: "family.deleted",
          targetId: oid(parent.familyId),
        }),
        1,
      );

      // The other family is untouched
      assert.equal(await Child.countDocuments({ _id: other.childId }), 1);
      assert.equal(await DailySummary.countDocuments({ childId: other.childId }), 1);
      assert.equal(await TeacherNote.countDocuments({ childId: other.childId }), 1);
      assert.equal(await WeeklyInsight.countDocuments({ childId: other.childId }), 1);
      assert.equal(await fileExists(other.storageKey), true);
    });

    it("the old token stops working", async () => {
      const { parent } = await makeFamily();
      await del({ password: PASSWORD }, parent.token);
      assert.equal((await api("/children", { token: parent.token })).status, 401);
    });
  });
});
