// Run once when the time on the planets is kept for Child growth: removes the old index that deleted
// it after three days. Until it is removed the database goes on deleting. Safe to run again.
//   node --env-file=.env scripts/migrate-planet-time-index.js
import dns from "node:dns";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";

const OLD = "seenAt_1";

export async function migratePlanetTimeIndex(db) {
  const times = db.collection("planettimes");
  const found = await times.indexExists(OLD).catch((error) => {
    // No collection yet: nothing to remove
    if (error.codeName === "NamespaceNotFound") return false;
    throw error;
  });
  if (found) await times.dropIndex(OLD);
  return { dropped: found ? [OLD] : [] };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: config } = await import("../src/shared/settings/env.js");
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  await mongoose.connect(config.databaseUrl, { autoIndex: false, autoCreate: false });
  try {
    console.log(await migratePlanetTimeIndex(mongoose.connection.db));
  } finally {
    await mongoose.disconnect();
  }
}
