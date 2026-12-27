// One-off database migration for the rename of "missions" to "tasks". Stop the API, back up the
// database, then run from apps/api:  node --env-file=.env scripts/migrate-missions-to-tasks.js
// It is safe to run again. The audit log is append-only, so its old entries are not changed.
import { pathToFileURL } from "node:url";
import dns from "node:dns";
import mongoose from "mongoose";

const COLLECTIONS = [
  ["missionassignments", "taskassignments"],
  ["storymissions", "storytasks"],
];

export async function migrateMissionsToTasks(db) {
  const existing = new Set((await db.listCollections().toArray()).map((c) => c.name));

  // Check everything before changing anything: records must never be overwritten
  for (const [from, to] of COLLECTIONS) {
    if (existing.has(from) && existing.has(to) && (await db.collection(to).countDocuments()) > 0) {
      throw new Error(`Both "${from}" and "${to}" hold records. Merge them by hand first.`);
    }
  }

  const result = { renamedCollections: [], renamedFields: 0, retypedContent: 0 };

  for (const [from, to] of COLLECTIONS) {
    if (existing.has(from)) {
      // The new collection can only be empty here (the API creates it when it starts)
      if (existing.has(to)) await db.collection(to).drop();
      await db.renameCollection(from, to);
      existing.add(to);
      result.renamedCollections.push(to);
    }
    if (!existing.has(to)) continue;

    const { modifiedCount } = await db
      .collection(to)
      .updateMany({ missionId: { $exists: true } }, { $rename: { missionId: "taskId" } });
    result.renamedFields += modifiedCount;
  }

  if (existing.has("storytasks")) {
    const storyTasks = db.collection("storytasks");
    if (await storyTasks.indexExists("missionId_1")) await storyTasks.dropIndex("missionId_1");
    await storyTasks.createIndex({ taskId: 1 });
  }

  // The driver is used directly: published content cannot be edited through the model
  const { modifiedCount } = await db
    .collection("contents")
    .updateMany({ type: "mission" }, { $set: { type: "task" } });
  result.retypedContent = modifiedCount;

  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: config } = await import("../src/shared/settings/env.js");
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  await mongoose.connect(config.databaseUrl, { autoIndex: false, autoCreate: false });
  try {
    console.log(await migrateMissionsToTasks(mongoose.connection.db));
  } finally {
    await mongoose.disconnect();
  }
}
