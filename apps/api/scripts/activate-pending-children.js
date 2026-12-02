// One-off database migration for the removal of parental consent: children are now active as soon
// as the parent adds them, so every child still waiting for consent ("pending_consent") becomes
// active. Back up the database, then run from apps/api:
//   node --env-file=.env scripts/activate-pending-children.js
// It is safe to run again. Archived children are never changed.
import { pathToFileURL } from "node:url";
import dns from "node:dns";
import mongoose from "mongoose";

export async function activatePendingChildren(db) {
  // The driver is used directly: the model no longer knows the "pending_consent" status
  const { modifiedCount } = await db
    .collection("children")
    .updateMany({ status: "pending_consent" }, { $set: { status: "active" } });
  return { activatedChildren: modifiedCount };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: config } = await import("../src/config/env.js");
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  await mongoose.connect(config.databaseUrl, { autoIndex: false, autoCreate: false });
  try {
    console.log(await activatePendingChildren(mongoose.connection.db));
  } finally {
    await mongoose.disconnect();
  }
}
