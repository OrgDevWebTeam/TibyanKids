import config from "../settings/env.js";
import { createLocalObjectStore } from "./localObjectStore.js";
import { createS3ObjectStore } from "./s3ObjectStore.js";

export const contentMediaStorage =
  config.contentMediaStore === "s3"
    ? createS3ObjectStore({
        bucket: config.contentMediaS3Bucket,
        region: config.contentMediaS3Region,
        endpoint: config.contentMediaS3Endpoint,
      })
    : createLocalObjectStore(config.contentMediaDir);
