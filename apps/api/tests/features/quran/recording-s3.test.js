import { it, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import http from "node:http";
import { once } from "node:events";
import { startTestApp, stopTestApp } from "../../helpers/api.js";

// With AUDIO_STORE=s3 the recordings go to the bucket, not to a folder on this server. A tiny
// local server stands in for the bucket and remembers what it was sent.
let bucket;
const requests = [];

before(async () => {
  bucket = http.createServer((req, res) => {
    requests.push(`${req.method} ${req.url.split("?")[0]}`);
    req.resume();
    res.end();
  });
  bucket.listen(0, "127.0.0.1");
  await once(bucket, "listening");

  // Set before the app starts. Test values only.
  process.env.AUDIO_RETENTION_DAYS = "30";
  process.env.AUDIO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.AUDIO_TOKEN_SECRET = randomBytes(32).toString("hex");
  process.env.AUDIO_STORE = "s3";
  process.env.AUDIO_S3_BUCKET = "recordings";
  process.env.AUDIO_S3_REGION = "auto";
  process.env.AUDIO_S3_ENDPOINT = `http://127.0.0.1:${bucket.address().port}`;
  process.env.AWS_ACCESS_KEY_ID = "test-key";
  process.env.AWS_SECRET_ACCESS_KEY = "test-secret";
  await startTestApp();
});
after(async () => {
  await stopTestApp();
  bucket.close();
});

it("keeps recordings in the bucket when AUDIO_STORE is s3", async () => {
  const { audioStorage } = await import("../../../src/shared/storage/childRecordings.js");

  const key = await audioStorage.save(Buffer.from("voice"));
  await audioStorage.remove(key);

  assert.deepEqual(requests, [`PUT /recordings/${key}`, `DELETE /recordings/${key}`]);
});
