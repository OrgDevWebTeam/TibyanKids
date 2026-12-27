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
import { removeChildSessionVideos } from "../../teaching/services/recordingExpiry.js";

/** Deletes a child's files; false when a recording is still there, and an error for the photo. */
export async function removeChildFiles(childId) {
  // Files cannot be part of a transaction, so this comes before deleteChildData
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

/** Deletes every record of these children, inside a transaction; only the consents stay. */
export async function deleteChildData(childIds, session) {
  for (const { Model, onDelete } of CHILD_DATA) {
    if (onDelete !== "delete") continue;
    await Model.deleteMany({ childId: { $in: childIds } }, { session });
  }
  await Child.deleteMany({ _id: { $in: childIds } }, { session });
}
