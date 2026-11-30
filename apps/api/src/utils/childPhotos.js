import Child from "../Models/Child.js";
import config from "../config/env.js";
import { createPhotoStorage } from "./photoStorage.js";

// Where the app keeps children's profile pictures
export const childPhotos = createPhotoStorage(config.uploadDir);

// Deletes a child's picture. Nothing happens if there is none.
export async function removeChildPhoto(childId) {
  const child = await Child.findById(childId).select("+photoKey").lean();
  if (!child?.photoKey) return;

  // The file first: if this fails, we still know its name and can try again
  await childPhotos.remove(child.photoKey);
  await Child.updateOne({ _id: childId, photoKey: child.photoKey }, { $unset: { photoKey: 1 } });
}

// The same, for after another action has already succeeded: a failure is logged, not thrown
export async function discardChildPhoto(childId) {
  try {
    await removeChildPhoto(childId);
  } catch (error) {
    console.error(`Photo removal failed for child ${childId}: ${error.message}`);
  }
}
