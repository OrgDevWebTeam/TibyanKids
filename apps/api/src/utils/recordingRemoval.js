// Deletes recordings (the file and its record) and the voices of messages (the file only, SEC-006)
import AudioRecording from "../Models/AudioRecording.js";
import Child from "../Models/Child.js";
import TeacherMessage from "../Models/TeacherMessage.js";
import config from "../config/env.js";
import { audioStorage } from "./childRecordings.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// Runs a piece of work. A failure is logged, not thrown, so the rest goes on.
// Only the kind of error is logged: its message can contain the name of the file.
async function safely(what, work) {
  try {
    await work();
  } catch (error) {
    console.error(`Failed: ${what}: ${error.code ?? error.name}`);
  }
}

// Deletes every recording that matches. One that fails does not stop the others.
async function removeWhere(filter) {
  const recordings = await AudioRecording.find(filter).select("+storageKey").lean();

  for (const { _id, storageKey } of recordings) {
    await safely(`remove recording ${_id}`, async () => {
      // The file first: if this fails, the record stays and the next cleanup tries again
      await audioStorage.remove(storageKey);
      await AudioRecording.deleteOne({ _id });
    });
  }
}

// The messages whose voice file is still there
const WITH_VOICE = { "voice.storageKey": { $exists: true } };

// Deletes the voice of every message that matches. The message itself stays.
async function removeVoicesWhere(filter) {
  const messages = await TeacherMessage.find({ ...WITH_VOICE, ...filter })
    .select("+voice.storageKey")
    .lean();

  for (const { _id, voice } of messages) {
    await safely(`remove the voice of message ${_id}`, async () => {
      // The file first, for the same reason
      await audioStorage.remove(voice.storageKey);
      await TeacherMessage.updateOne(
        { _id },
        { $unset: { "voice.storageKey": "" }, $set: { "voice.removedAt": new Date() } },
      );
    });
  }
}

/** The voice of one message. It never throws. */
export async function discardVoice(messageId) {
  await safely(`remove the voice of message ${messageId}`, () =>
    removeVoicesWhere({ _id: messageId }),
  );
}

// For after consent was withdrawn or the child was archived. It never throws.
export async function discardChildRecordings(childId) {
  await safely(`remove the recordings of child ${childId}`, () => removeWhere({ childId }));
  await safely(`remove the voice messages of child ${childId}`, () =>
    removeVoicesWhere({ childId }),
  );
}

// Recordings past their delete date
async function removeExpired() {
  await removeWhere({ expiresAt: { $lte: new Date() } });
  await removeVoicesWhere({ "voice.expiresAt": { $lte: new Date() } });
}

// Recordings of children who are no longer active, when deleting them failed the first time
async function removeOfInactiveChildren() {
  const childIds = [
    ...(await AudioRecording.distinct("childId")),
    ...(await TeacherMessage.distinct("childId", WITH_VOICE)),
  ];
  const active = await Child.distinct("_id", { _id: { $in: childIds }, status: "active" });
  const activeIds = new Set(active.map(String));

  const inactive = childIds.filter((id) => !activeIds.has(String(id)));
  await removeWhere({ childId: { $in: inactive } });
  await removeVoicesWhere({ childId: { $in: inactive } });
}

// Files that no record points to. Only those older than any new recording may be, so that a
// connection to a wrong database cannot delete recordings that are still needed.
async function removeLostFiles() {
  const days = Math.max(config.audioRetentionDays, 1);
  const before = Date.now() - days * DAY_MS;
  const oldFiles = (await audioStorage.list()).filter((file) => file.savedAt < before);

  for (const { key } of oldFiles) {
    await safely("remove a lost recording file", async () => {
      const needed =
        (await AudioRecording.exists({ storageKey: key })) ||
        (await TeacherMessage.exists({ "voice.storageKey": key }));
      if (!needed) await audioStorage.remove(key);
    });
  }
}

export async function cleanUpRecordings() {
  await safely("remove expired recordings", removeExpired);
  await safely("remove recordings of inactive children", removeOfInactiveChildren);
  await safely("remove lost recording files", removeLostFiles);
}

// Now, and then every hour. unref: the timer alone does not keep the server running.
export function startRecordingCleanup() {
  cleanUpRecordings();
  setInterval(cleanUpRecordings, HOUR_MS).unref();
}
