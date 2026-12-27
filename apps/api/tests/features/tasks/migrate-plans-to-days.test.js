// The migration of the old Quran and Arabic plans to plans made of days
// (scripts/migrate-plans-to-days.js)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { migratePlansToDays } from "../../../scripts/migrate-plans-to-days.js";
import ArabicPlan from "../../../src/features/arabic/models/ArabicPlan.js";
import QuranPlan from "../../../src/features/quran/models/QuranPlan.js";
import { connectTestDb, disconnectTestDb } from "../../helpers/db.js";

describe("moving old plans to days", () => {
  let db;
  const by = new mongoose.Types.ObjectId();

  before(async () => {
    await connectTestDb();
    db = mongoose.connection.db;
  });
  after(disconnectTestDb);
  beforeEach(() => db.dropDatabase());

  it("writes to the collections the models read", () => {
    assert.equal(QuranPlan.collection.name, "quranplans");
    assert.equal(ArabicPlan.collection.name, "arabicplans");
  });

  it("turns the old lessons into the same days, and can run again", async () => {
    await db.collection("quranplans").insertMany([
      { level: "beginner", surah: 1, fromAyah: 2, toAyah: 7, ayatPerLesson: 4, updatedBy: by },
      { level: "advanced", surah: 112, fromAyah: 1, toAyah: 4, updatedBy: by },
    ]);
    await db.collection("arabicplans").insertOne({
      level: "beginner",
      items: ["L-BA", "L-TA", "L-THA", "L-JEEM"],
      updatedBy: by,
    });

    assert.deepEqual(await migratePlansToDays(db), { quran: 2, arabic: 1 });
    const beginner = await QuranPlan.findOne({ level: "beginner" }).lean();
    assert.deepEqual(
      beginner.days.map(({ surah, fromAyah, toAyah }) => [surah, fromAyah, toAyah]),
      [
        [1, 2, 5],
        [1, 6, 7],
      ],
    );
    assert.equal("ayatPerLesson" in beginner || "surah" in beginner, false);
    // Without its number of ayat, an old plan had the default five
    const advanced = await QuranPlan.findOne({ level: "advanced" }).lean();
    assert.equal(advanced.days.length, 1);
    const arabic = await ArabicPlan.findOne().lean();
    assert.deepEqual(arabic.days, [["L-BA", "L-TA", "L-THA"], ["L-JEEM"]]);
    assert.equal("items" in arabic, false);

    assert.deepEqual(await migratePlansToDays(db), { quran: 0, arabic: 0 });
  });
});
