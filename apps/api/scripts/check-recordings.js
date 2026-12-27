// Checks that every recording and voice (of a message or a review) can still be found and unlocked, for the backup drill (NFR-BACKUP001,
// docs/SECURITY-GATES.md drill B). Run from apps/api with the settings of the environment to check:
//   node --env-file=.env scripts/check-recordings.js
// It only reads: nothing is changed or deleted. It prints counts, never file names or child ids.
// It exits with 1 when a recording is missing or cannot be unlocked.
import { pathToFileURL } from "node:url";
import dns from "node:dns";
import mongoose from "mongoose";
import AudioRecording from "../src/features/quran/models/AudioRecording.js";
import TeacherMessage from "../src/features/teaching/models/TeacherMessage.js";
import TeacherNote from "../src/features/teaching/models/TeacherNote.js";

// `storage` is the app's audio storage (src/shared/storage/childRecordings.js). Tests pass their own.
export async function checkRecordings(storage, now = new Date()) {
  const counts = {
    records: 0,
    readable: 0,
    missingFile: 0,
    unreadable: 0,
    expired: 0,
    filesWithoutRecord: 0,
  };
  const known = new Set();

  const voices = [];
  for (const Model of [TeacherMessage, TeacherNote]) {
    const found = await Model.find({ "voice.storageKey": { $exists: true } })
      .select("+voice.storageKey")
      .lean();
    voices.push(...found.map((record) => record.voice));
  }
  const recordings = [...(await AudioRecording.find().select("+storageKey").lean()), ...voices];
  for (const { storageKey, expiresAt } of recordings) {
    counts.records += 1;
    known.add(storageKey);
    // Past its delete date: the hourly cleanup removes it
    if (expiresAt <= now) counts.expired += 1;

    try {
      const audio = await storage.read(storageKey);
      if (audio) counts.readable += 1;
      else counts.missingFile += 1;
    } catch {
      // A wrong AUDIO_ENCRYPTION_KEY, or a file that was changed
      counts.unreadable += 1;
    }
  }

  // Left by a failed deletion. The cleanup removes them once they are old enough.
  const files = await storage.list();
  counts.filesWithoutRecord = files.filter((file) => !known.has(file.key)).length;

  return counts;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: config } = await import("../src/shared/settings/env.js");
  const { audioStorage, keepsRecordings } =
    await import("../src/shared/storage/childRecordings.js");
  if (!keepsRecordings) {
    console.error("Set AUDIO_RETENTION_DAYS and AUDIO_ENCRYPTION_KEY: they are needed to unlock.");
    process.exit(1);
  }

  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  await mongoose.connect(config.databaseUrl, { autoIndex: false, autoCreate: false });
  try {
    const counts = await checkRecordings(audioStorage);
    process.stdout.write(`${JSON.stringify(counts, null, 2)}\n`);
    if (counts.missingFile > 0 || counts.unreadable > 0) process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
