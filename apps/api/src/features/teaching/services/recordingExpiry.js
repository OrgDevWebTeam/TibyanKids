import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupRecording from "../models/GroupRecording.js";
import SessionRecording from "../models/SessionRecording.js";
import { noteAudit } from "../../../shared/security/audit.js";
import { sessionVideos } from "../controllers/sessionRecordingController.js";

/** Deletes the videos that match. Gives back how many. */
async function deleteVideos(Model, filter) {
  const recordings = await Model.find(filter).select("+storageKey").lean();
  for (const recording of recordings) {
    // The file first: if this fails, the record still says it must be deleted
    if (sessionVideos) await sessionVideos.remove(recording.storageKey);
    await Model.deleteOne({ _id: recording._id });
  }
  return recordings.length;
}

/**
 * Deletes every video a child may be in (the child's deletion, BE-13). One child cannot be cut out
 * of a group session's video, so all of it goes.
 */
export async function removeChildSessionVideos(childId) {
  await deleteVideos(SessionRecording, { childId });
  const sessionIds = await GroupEnrollment.distinct("sessionId", { childId });
  await deleteVideos(GroupRecording, { sessionId: { $in: sessionIds } });
}

/** Deletes the videos past their delete date. Gives back how many. */
export async function deleteExpiredRecordings(now = new Date()) {
  const expired = { expiresAt: { $lte: now } };
  const lessons = await deleteVideos(SessionRecording, expired);
  const count = lessons + (await deleteVideos(GroupRecording, expired));
  if (count > 0) {
    await noteAudit({
      action: "recordings.expired",
      meta: { field: "session videos", newValue: String(count) },
    });
  }
  return count;
}

/** Checks every hour. */
export function startRecordingExpiry() {
  const run = async () => {
    try {
      await deleteExpiredRecordings();
    } catch (error) {
      console.error(`Deleting old session videos failed: ${error.message}`);
    }
  };
  void run();
  setInterval(run, 60 * 60 * 1000).unref();
}
