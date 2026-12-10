// Deleting children's data (BE-13), shared by the deletion of one child and of a whole family.
import AudioRecording from "../Models/AudioRecording.js";
import Child from "../Models/Child.js";
import { removeChildPhoto } from "../utils/childPhotos.js";
import { discardChildRecordings } from "../utils/recordingRemoval.js";
import { CHILD_DATA } from "./childData.js";

/**
 * Removes a child's photo and recording files. Files cannot be part of a transaction, so call this
 * before deleteChildData. Throws if the photo cannot be removed. Returns false if a recording file
 * is still there: each file is removed before its record, so a record left means its file is too.
 */
export async function removeChildFiles(childId) {
  await removeChildPhoto(childId);
  await discardChildRecordings(childId);
  return (await AudioRecording.countDocuments({ childId })) === 0;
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
