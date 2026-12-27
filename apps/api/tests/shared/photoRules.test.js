import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { photoSettingProblems } from "../../src/shared/settings/photoRules.js";

describe("profile picture settings (SEC-003)", () => {
  const bucket = {
    NODE_ENV: "production",
    PHOTO_STORE: "s3",
    PHOTO_S3_BUCKET: "photos",
    PHOTO_S3_REGION: "eu-central-1",
    PHOTO_ENCRYPTION_KEY: "a".repeat(64),
  };
  const problems = (env) => photoSettingProblems(env).map((problem) => problem.setting);

  it("accepts a bucket with a key, and a folder outside production", () => {
    assert.deepEqual(problems(bucket), []);
    assert.deepEqual(problems({ NODE_ENV: "development", PHOTO_STORE: "local" }), []);
  });

  it("refuses the server's own folder in production", () => {
    assert.deepEqual(problems({ NODE_ENV: "production", PHOTO_STORE: "local" }), ["PHOTO_STORE"]);
  });

  it("needs the bucket, the region and the key for s3", () => {
    for (const setting of ["PHOTO_S3_BUCKET", "PHOTO_S3_REGION", "PHOTO_ENCRYPTION_KEY"]) {
      assert.deepEqual(problems({ ...bucket, [setting]: undefined }), [setting]);
    }
  });

  it("refuses the bucket and the key of the recordings", () => {
    assert.deepEqual(problems({ ...bucket, AUDIO_STORE: "s3", AUDIO_S3_BUCKET: "photos" }), [
      "PHOTO_S3_BUCKET",
    ]);
    assert.deepEqual(problems({ ...bucket, AUDIO_ENCRYPTION_KEY: bucket.PHOTO_ENCRYPTION_KEY }), [
      "PHOTO_ENCRYPTION_KEY",
    ]);
  });
});
