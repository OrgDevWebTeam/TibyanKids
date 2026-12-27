// One-off database migration for plans made of days (2026-12-23): a Quran plan's surah, range and
// ayat per lesson, and an Arabic plan's list of items, become the same lessons as a list of days
// (src/features/quran/services/quranPlan.js, src/features/arabic/services/arabicOrder.js). So a child in the middle of a plan keeps their
// place. Back up the database, then run from apps/api:
//   node --env-file=.env scripts/migrate-plans-to-days.js
// It is safe to run again: a plan that has days is left as it is.
import { pathToFileURL } from "node:url";
import dns from "node:dns";
import mongoose from "mongoose";
import { PER_DAY } from "../src/features/arabic/services/arabicDay.js";
import { LEVEL_STAGES, cutIntoDays } from "../src/features/arabic/services/arabicOrder.js";
import { DEFAULT_AYAT_PER_LESSON, daysOf } from "../src/features/quran/services/quranLessons.js";
import { AYAT } from "../src/features/quran/services/referenceAyat.js";

/** An old Quran plan's lessons, as days. */
function quranDays({ surah, fromAyah, toAyah, ayatPerLesson }) {
  const ayat = AYAT.filter((a) => a.surah === surah && a.ayah >= fromAyah && a.ayah <= toAyah);
  return daysOf(ayat, ayatPerLesson ?? DEFAULT_AYAT_PER_LESSON);
}

export async function migratePlansToDays(db) {
  const result = { quran: 0, arabic: 0 };
  const old = { days: { $exists: false } };

  const quran = db.collection("quranplans");
  for await (const plan of quran.find(old)) {
    await quran.updateOne(
      { _id: plan._id },
      {
        $set: { days: quranDays(plan) },
        $unset: { surah: "", fromAyah: "", toAyah: "", ayatPerLesson: "" },
      },
    );
    result.quran += 1;
  }

  const arabic = db.collection("arabicplans");
  for await (const plan of arabic.find(old)) {
    const days = cutIntoDays(plan.items ?? [], PER_DAY[LEVEL_STAGES[plan.level]]);
    await arabic.updateOne({ _id: plan._id }, { $set: { days }, $unset: { items: "" } });
    result.arabic += 1;
  }
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: config } = await import("../src/shared/settings/env.js");
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  await mongoose.connect(config.databaseUrl, { autoIndex: false, autoCreate: false });
  try {
    console.log(await migratePlansToDays(mongoose.connection.db));
  } finally {
    await mongoose.disconnect();
  }
}
