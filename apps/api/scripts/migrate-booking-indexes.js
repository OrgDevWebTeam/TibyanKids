// Run once when teachers get their own time zones: removes the old unique indexes of bookings, which
// take the same hour in two time zones for one time. The new ones, with the zone, are made when the
// API starts. Safe to run again.
//   node --env-file=.env scripts/migrate-booking-indexes.js
import dns from "node:dns";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";

const OLD = ["teacherId_1_weekday_1_start_1", "childId_1_weekday_1_start_1"];

export async function migrateBookingIndexes(db) {
  const bookings = db.collection("bookings");
  const dropped = [];
  for (const name of OLD) {
    if (!(await bookings.indexExists(name))) continue;
    await bookings.dropIndex(name);
    dropped.push(name);
  }
  return { dropped };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: config } = await import("../src/shared/settings/env.js");
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  await mongoose.connect(config.databaseUrl, { autoIndex: false, autoCreate: false });
  try {
    console.log(await migrateBookingIndexes(mongoose.connection.db));
  } finally {
    await mongoose.disconnect();
  }
}
