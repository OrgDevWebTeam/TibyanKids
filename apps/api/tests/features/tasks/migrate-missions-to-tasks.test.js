import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { migrateMissionsToTasks } from "../../../scripts/migrate-missions-to-tasks.js";
import StoryTask from "../../../src/features/tasks/models/StoryTask.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import { connectTestDb, disconnectTestDb } from "../../helpers/db.js";

describe("moving old mission records to tasks", () => {
  let db;
  const id = () => new mongoose.Types.ObjectId();

  before(async () => {
    await connectTestDb();
    db = mongoose.connection.db;
  });
  after(disconnectTestDb);
  beforeEach(() => db.dropDatabase());

  async function seedOldRecords() {
    const missionId = id();
    await db.collection("contents").insertMany([
      { _id: missionId, type: "mission", status: "published" },
      { type: "story", status: "published" },
    ]);
    await db.collection("missionassignments").insertOne({ missionId });
    await db.collection("storymissions").insertOne({ storyId: id(), missionId });
    await db.collection("storymissions").createIndex({ missionId: 1 });
    return missionId;
  }

  it("writes to the collections the models read", () => {
    assert.equal(TaskAssignment.collection.name, "taskassignments");
    assert.equal(StoryTask.collection.name, "storytasks");
  });

  it("renames the collections, the field and the content type, and can run again", async () => {
    const taskId = await seedOldRecords();
    // An API that started before the migration leaves an empty new collection
    await db.createCollection("taskassignments");

    assert.deepEqual(await migrateMissionsToTasks(db), {
      renamedCollections: ["taskassignments", "storytasks"],
      renamedFields: 2,
      retypedContent: 1,
    });

    for (const name of ["taskassignments", "storytasks"]) {
      const record = await db.collection(name).findOne();
      assert.deepEqual(record.taskId, taskId);
      assert.equal("missionId" in record, false);
    }
    assert.equal((await db.collection("contents").findOne({ _id: taskId })).type, "task");
    assert.equal(await db.collection("contents").countDocuments({ type: "story" }), 1);

    const indexes = (await db.collection("storytasks").indexes()).map((i) => i.name);
    assert.ok(indexes.includes("taskId_1"));
    assert.ok(!indexes.includes("missionId_1"));

    assert.deepEqual(await migrateMissionsToTasks(db), {
      renamedCollections: [],
      renamedFields: 0,
      retypedContent: 0,
    });
  });

  it("changes nothing when both the old and the new collection hold records", async () => {
    const taskId = await seedOldRecords();
    await db.collection("storytasks").insertOne({ storyId: id(), taskId });

    await assert.rejects(migrateMissionsToTasks(db), /Merge them by hand/);
    assert.equal(await db.collection("missionassignments").countDocuments(), 1);
    assert.equal(await db.collection("contents").countDocuments({ type: "mission" }), 1);
  });

  it("does nothing on an empty database", async () => {
    assert.deepEqual(await migrateMissionsToTasks(db), {
      renamedCollections: [],
      renamedFields: 0,
      retypedContent: 0,
    });
  });
});
