import config from "../settings/env.js";
import { createAudioCipher } from "./audioCipher.js";
import { createLocalObjectStore } from "./localObjectStore.js";
import { createPhotoStorage } from "./photoStorage.js";
import { createS3ObjectStore } from "./s3ObjectStore.js";

// Where the app keeps the profile pictures of children and teachers, and the children's name clips
// (childNameClips.js): a bucket of their own (PHOTO_STORE=s3), or the folder UPLOAD_DIR on this
// server. With a key they are encrypted in the same way as recordings.
export const profilePhotos = createPhotoStorage({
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
