// One-off database migration for the readable codes (tibyan v2, "content admin": CW-0124): content
// created before codes gets one, oldest first, and every version of a piece of content gets the
// same one (src/features/content/services/contentCode.js). Back up the database, then run from apps/api:
//   node --env-file=.env scripts/backfill-content-codes.js
// It is safe to run again: content that has a code keeps it.
import { pathToFileURL } from "node:url";
import dns from "node:dns";
import mongoose from "mongoose";
import { codeFor } from "../src/features/content/services/contentCode.js";

export async function backfillContentCodes(db) {
  const contents = db.collection("contents");
  const counters = db.collection("counters");
  let given = 0;

  // The driver is used directly: published content cannot be edited through the model
  const missing = contents
    .find({ code: { $exists: false } })
    .sort({ createdAt: 1, _id: 1 })
    .project({ _id: 1, rootId: 1 });
  for await (const { _id, rootId } of missing) {
    const root = rootId ?? _id;
    const lineage = { $or: [{ _id: root }, { rootId: root }] };
    // An earlier version may already have one (it was given in this loop, or made after codes came)
    const coded = await contents.findOne({ ...lineage, code: { $exists: true } });
    let code = coded?.code;
    if (!code) {
      const counter = await counters.findOneAndUpdate(
        { _id: "content" },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after" },
      );
      code = codeFor(counter.seq);
    }
    const { modifiedCount } = await contents.updateMany(
      { ...lineage, code: { $exists: false } },
      { $set: { code } },
    );
    given += modifiedCount;
  }

  return { given };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: config } = await import("../src/shared/settings/env.js");
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  await mongoose.connect(config.databaseUrl, { autoIndex: false, autoCreate: false });
  try {
    console.log(await backfillContentCodes(mongoose.connection.db));
  } finally {
    await mongoose.disconnect();
  }
}
