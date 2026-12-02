import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { activatePendingChildren } from "../../scripts/activate-pending-children.js";
import Child from "../../src/Models/Child.js";
import { connectTestDb, disconnectTestDb } from "../helpers/db.js";

describe("activating children who waited for consent", () => {
  let db;
  const statusOf = async (_id) => (await db.collection("children").findOne({ _id })).status;

  before(async () => {
    await connectTestDb();
    db = mongoose.connection.db;
  });
  after(disconnectTestDb);
  beforeEach(() => db.dropDatabase());

  it("writes to the collection the model reads", () => {
    assert.equal(Child.collection.name, "children");
  });

  it("makes waiting children active, leaves the others alone, and can run again", async () => {
    const familyId = new mongoose.Types.ObjectId();
    const { insertedIds } = await db.collection("children").insertMany([
      { familyId, name: "A", status: "pending_consent" },
      { familyId, name: "B", status: "pending_consent" },
      { familyId, name: "C", status: "active" },
      { familyId, name: "D", status: "archived" },
    ]);

    assert.deepEqual(await activatePendingChildren(db), { activatedChildren: 2 });
    assert.deepEqual(await Promise.all(Object.values(insertedIds).map(statusOf)), [
      "active",
      "active",
      "active",
      "archived",
    ]);

    // A second run finds nothing to do
    assert.deepEqual(await activatePendingChildren(db), { activatedChildren: 0 });
  });

  it("the API can still read a waiting child before the script runs", async () => {
    const { insertedId } = await db
      .collection("children")
      .insertOne({ familyId: new mongoose.Types.ObjectId(), name: "E", status: "pending_consent" });
    const child = await Child.findById(insertedId).lean();
    assert.equal(child.status, "pending_consent");
  });
});
