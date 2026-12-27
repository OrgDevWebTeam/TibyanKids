import config from "../settings/env.js";
import { createAudioCipher } from "./audioCipher.js";
import { createLocalObjectStore } from "./localObjectStore.js";
import { createPhotoStorage } from "./photoStorage.js";
import { createS3ObjectStore } from "./s3ObjectStore.js";

// Where the pictures and the name clips are kept: a bucket of their own, or UPLOAD_DIR on this server.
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
