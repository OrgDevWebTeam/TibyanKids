// Puts packages/contracts/data/placement_items.json in the database as release 1 of the placement
// bank (docs/contracts/placement-items.md). It does nothing once a release exists, so it is safe to
// run again, and in any environment: the API does the same when it starts.
//   npm run seed:placement
import mongoose from "mongoose";
import config from "../src/shared/settings/env.js";
import { seedPlacementBank } from "../src/features/placement/services/placementBank.js";

try {
  await mongoose.connect(config.databaseUrl);
  const { created } = await seedPlacementBank();
  console.log(
    created
      ? "Placement bank seeded: release 1 is placement_items.json"
      : "The placement bank already has a release: nothing to do",
  );
} catch (error) {
  console.error("Placement bank seed failed:", error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
