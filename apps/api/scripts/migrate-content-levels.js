// One-off database migration for the named levels (Osama, 17/12): Content.level and
// Competency.levels change from numbers (1 to 5) to beginner, intermediate or advanced
// (src/features/content/services/contentLevels.js). Back up the database, then run from apps/api:
//   node --env-file=.env scripts/migrate-content-levels.js
// It is safe to run again. The audit log is append-only, so its old entries are not changed.
import { pathToFileURL } from "node:url";
import dns from "node:dns";
import mongoose from "mongoose";

const NAMES = [
  ["beginner", [1]],
  ["intermediate", [2, 3]],
  ["advanced", [4, 5]],
];

export async function migrateContentLevels(db) {
  const result = { contents: 0, competencies: 0 };

  // The driver is used directly: published content cannot be edited through the model
  for (const [name, numbers] of NAMES) {
    const { modifiedCount } = await db
      .collection("contents")
      .updateMany({ level: { $in: numbers } }, { $set: { level: name } });
    result.contents += modifiedCount;
  }

  const competencies = db.collection("competencies");
  for await (const { _id, levels } of competencies.find({ "levels.0": { $type: "number" } })) {
    const named = [...new Set(levels.map((n) => NAMES.find(([, ns]) => ns.includes(n))?.[0]))];
    await competencies.updateOne({ _id }, { $set: { levels: named.filter(Boolean) } });
    result.competencies += 1;
  }

  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: config } = await import("../src/shared/settings/env.js");
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  await mongoose.connect(config.databaseUrl, { autoIndex: false, autoCreate: false });
  try {
    console.log(await migrateContentLevels(mongoose.connection.db));
  } finally {
    await mongoose.disconnect();
  }
}
