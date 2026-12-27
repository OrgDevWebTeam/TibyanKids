// Deleting children's data (BE-13), shared by the deletion of one child and of a whole family.
import AudioRecording from "../../quran/models/AudioRecording.js";
import Child from "../../children/models/Child.js";
import GroupEnrollment from "../../teaching/models/GroupEnrollment.js";
import GroupRecording from "../../teaching/models/GroupRecording.js";
import SessionRecording from "../../teaching/models/SessionRecording.js";
import TeacherMessage from "../../teaching/models/TeacherMessage.js";
import TeacherNote from "../../teaching/models/TeacherNote.js";
import { removeChildPhoto } from "../../../shared/storage/childPhotos.js";
import { removeNameClips } from "../../../shared/storage/childNameClips.js";
import { discardChildRecordings } from "../../../shared/storage/recordingRemoval.js";
import { CHILD_DATA } from "./childData.js";
import { removeChildSessionVideos } from "../../teaching/controllers/sessionRecordingController.js";

/**
 * Removes a child's photo, name clip, recording, voice message and session video files. Files cannot be part of a transaction, so call this
 * before deleteChildData. Throws if the photo cannot be removed. Returns false if a recording file
 * is still there: each file is removed before its record, so a record left means its file is too.
 */
export async function removeChildFiles(childId) {
  await removeChildPhoto(childId);
  await removeNameClips(childId);
  await discardChildRecordings(childId);
  await removeChildSessionVideos(childId);
  const groupIds = await GroupEnrollment.distinct("sessionId", { childId });
  const left = await Promise.all([
    AudioRecording.exists({ childId }),
    SessionRecording.exists({ childId }),
    GroupRecording.exists({ sessionId: { $in: groupIds } }),
    TeacherMessage.exists({ childId, "voice.storageKey": { $exists: true } }),
    TeacherNote.exists({ childId, "voice.storageKey": { $exists: true } }),
  ]);
  return !left.some(Boolean);
}

/**
 * Deletes every record of these children, from the one list, then the children themselves.
 * Call it inside inTransaction, after the files (photo, recordings) are already gone.
 * Records marked "keep" (the consent records) stay as history.
 */
export async function deleteChildData(childIds, session) {
  for (const { Model, onDelete } of CHILD_DATA) {
    if (onDelete !== "delete") continue;
    await Model.deleteMany({ childId: { $in: childIds } }, { session });
  }
  await Child.deleteMany({ _id: { $in: childIds } }, { session });
}
