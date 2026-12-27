// Deletes recordings (the file and its record) and the voices of messages and of teachers' reviews (the
// file only, SEC-006)
import AudioRecording from "../../features/quran/models/AudioRecording.js";
import Child from "../../features/children/models/Child.js";
import TeacherNote from "../../features/teaching/models/TeacherNote.js";
import TeacherMessage from "../../features/teaching/models/TeacherMessage.js";
import config from "../settings/env.js";
import { WAITING_SOURCES } from "../../features/teaching/services/noteRules.js";
import { noteAudit } from "../security/audit.js";
import { audioStorage } from "./childRecordings.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// Runs a piece of work. A failure is logged, not thrown, so the rest goes on. True when it worked.
// Only the kind of error is logged: its message can contain the name of the file.
async function safely(what, work) {
  try {
    await work();
    return true;
  } catch (error) {
    console.error(`Failed: ${what}: ${error.code ?? error.name}`);
    return false;
  }
}

// Deletes every recording that matches. One that fails does not stop the others. Gives back how many.
async function removeWhere(filter) {
  const recordings = await AudioRecording.find(filter).select("+storageKey").lean();
  let removed = 0;

  for (const { _id, storageKey } of recordings) {
    const done = await safely(`remove recording ${_id}`, async () => {
      // The file first: if this fails, the record stays and the next cleanup tries again
      await audioStorage.remove(storageKey);
      await AudioRecording.deleteOne({ _id });
    });
    if (done) removed += 1;
  }
  return removed;
}

// What can have a voice, and those whose voice file is still there
const VOICE_MODELS = [TeacherMessage, TeacherNote];
const WITH_VOICE = { "voice.storageKey": { $exists: true } };

// Deletes the voice of every message and review that matches. The message or the review itself stays.
async function removeVoicesWhere(filter, models = VOICE_MODELS) {
  let removed = 0;
  for (const Model of models) removed += await removeVoicesOf(Model, filter);
  return removed;
}

async function removeVoicesOf(Model, filter) {
  const records = await Model.find({ ...WITH_VOICE, ...filter })
    .select("+voice.storageKey")
    .lean();
  let removed = 0;

  for (const { _id, voice } of records) {
    const done = await safely(`remove the voice of ${Model.modelName} ${_id}`, async () => {
      // The file first, for the same reason
      await audioStorage.remove(voice.storageKey);
      await Model.updateOne(
        { _id },
        { $unset: { "voice.storageKey": "" }, $set: { "voice.removedAt": new Date() } },
      );
    });
    if (done) removed += 1;
  }
  return removed;
}

/** The voice of one message or review. It never throws. */
export async function discardVoice(Model, id) {
  await safely(`remove the voice of ${Model.modelName} ${id}`, () =>
    removeVoicesWhere({ _id: id }, [Model]),
  );
}

// For after consent was withdrawn or the child was archived. It never throws.
export async function discardChildRecordings(childId) {
  await safely(`remove the recordings of child ${childId}`, () => removeWhere({ childId }));
  await safely(`remove the voices for child ${childId}`, () => removeVoicesWhere({ childId }));
}

// The attempts, out of these, that a teacher reviews: only their recordings may stay
async function reviewedAttempts(attemptIds) {
  const ids = await TeacherNote.distinct("attemptId", {
    attemptId: { $in: attemptIds },
    source: { $in: WAITING_SOURCES },
  });
  return new Set(ids.map(String));
}

/**
 * After a session's notes are made: deletes the recordings of its tries that did not become a
 * review (only those are kept, Mohammad and Qussai, 2026-12-17). It never throws.
 */
export async function dropUnreviewedRecordings(session) {
  await safely(`remove the unreviewed recordings of session ${session._id}`, async () => {
    const attemptIds = session.tries.map((t) => t.attemptId).filter(Boolean);
    const reviewed = await reviewedAttempts(attemptIds);
    await removeWhere({ attemptId: { $in: attemptIds.filter((id) => !reviewed.has(String(id))) } });
  });
}

// A day is far more than a session lasts (10 minutes) and the notes job takes (every 5)
const UNREVIEWED_AFTER_MS = DAY_MS;

// Recordings that never became a review: a try outside a session, or a session whose clean-up
// failed
async function removeUnreviewed() {
  const old = await AudioRecording.find({
    createdAt: { $lte: new Date(Date.now() - UNREVIEWED_AFTER_MS) },
  })
    .select("attemptId")
    .lean();
  const reviewed = await reviewedAttempts(old.map((r) => r.attemptId));
  const unreviewed = old.filter((r) => !reviewed.has(String(r.attemptId))).map((r) => r._id);
  if (unreviewed.length > 0) await removeWhere({ _id: { $in: unreviewed } });
}

// Recordings past their delete date
async function removeExpired() {
  const count =
    (await removeWhere({ expiresAt: { $lte: new Date() } })) +
    (await removeVoicesWhere({ "voice.expiresAt": { $lte: new Date() } }));
  // The proof that recordings go when we say they do. A number only: whose they were is gone too
  if (count > 0) {
    await noteAudit({
      action: "recordings.expired",
      meta: { field: "voice recordings", newValue: String(count) },
    });
  }
}

// Recordings of children who are no longer active, when deleting them failed the first time
async function removeOfInactiveChildren() {
  const childIds = [
    ...(await AudioRecording.distinct("childId")),
    ...(await TeacherMessage.distinct("childId", WITH_VOICE)),
    ...(await TeacherNote.distinct("childId", WITH_VOICE)),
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
        (await TeacherMessage.exists({ "voice.storageKey": key })) ||
        (await TeacherNote.exists({ "voice.storageKey": key }));
      if (!needed) await audioStorage.remove(key);
    });
  }
}

export async function cleanUpRecordings() {
  await safely("remove expired recordings", removeExpired);
  await safely("remove recordings of inactive children", removeOfInactiveChildren);
  await safely("remove recordings that were not reviewed", removeUnreviewed);
  await safely("remove lost recording files", removeLostFiles);
}

// Now, and then every hour. unref: the timer alone does not keep the server running.
export function startRecordingCleanup() {
  cleanUpRecordings();
  setInterval(cleanUpRecordings, HOUR_MS).unref();
}
