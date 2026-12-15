import Child from "../Models/Child.js";
import config from "../config/env.js";
import { createAudioCipher } from "./audioCipher.js";
import { createLocalObjectStore } from "./localObjectStore.js";
import { createPhotoStorage } from "./photoStorage.js";
import { createS3ObjectStore } from "./s3ObjectStore.js";

// Where the app keeps children's profile pictures, and their name clips (childNameClips.js): a
// bucket of their own (PHOTO_STORE=s3), or the folder UPLOAD_DIR on this server. With a key they are
// encrypted in the same way as recordings.
export const childPhotos = createPhotoStorage({
  store:
    config.photoStore === "s3"
      ? createS3ObjectStore({
          bucket: config.photoS3Bucket,
          region: config.photoS3Region,
          endpoint: config.photoS3Endpoint,
        })
      : createLocalObjectStore(config.uploadDir),
  cipher: config.photoEncryptionKey ? createAudioCipher(config.photoEncryptionKey) : null,
});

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
