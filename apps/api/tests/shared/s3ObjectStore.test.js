import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createS3ObjectStore } from "../../src/shared/storage/s3ObjectStore.js";

// A pretend S3 that keeps files in memory and answers like the real one. It gives two files per
// page, so that reading several pages is tested.
function fakeS3() {
  const files = new Map();
  const requests = [];

  const answers = {
    PutObjectCommand: ({ Key, Body }) => {
      files.set(Key, { data: Buffer.from(Body), savedAt: new Date() });
    },
    GetObjectCommand: ({ Key }) => {
      if (!files.has(Key)) throw Object.assign(new Error("not found"), { name: "NoSuchKey" });
      return { Body: { transformToByteArray: async () => new Uint8Array(files.get(Key).data) } };
    },
    DeleteObjectCommand: ({ Key }) => {
      files.delete(Key);
    },
    ListObjectsV2Command: ({ ContinuationToken = 0 }) => {
      const start = Number(ContinuationToken);
      const all = [...files].map(([Key, { savedAt }]) => ({ Key, LastModified: savedAt }));
      const more = start + 2 < all.length;
      return {
        Contents: all.slice(start, start + 2),
        NextContinuationToken: more ? String(start + 2) : undefined,
      };
    },
  };

  return {
    files,
    requests,
    async send(command) {
      requests.push({ name: command.constructor.name, input: command.input });
      return answers[command.constructor.name](command.input);
    },
  };
}

describe("S3 object store", () => {
  const data = Buffer.from("locked audio");
  let s3;
  let store;

  beforeEach(() => {
    s3 = fakeS3();
    store = createS3ObjectStore({ bucket: "recordings", client: s3 });
  });

  it("saves, reads and deletes a file in the bucket", async () => {
    await store.put("a.bin", data);
    assert.deepEqual(await store.get("a.bin"), data);

    await store.remove("a.bin");
    assert.equal(await store.get("a.bin"), null);
    assert.ok(s3.requests.every((request) => request.input.Bucket === "recordings"));
  });

  it("gives back a Buffer, like the local store", async () => {
    await store.put("a.bin", data);

    assert.ok(Buffer.isBuffer(await store.get("a.bin")));
  });

  it("lists every file with its date, over several pages", async () => {
    const keys = ["a.bin", "b.bin", "c.bin", "d.bin", "e.bin"];
    for (const key of keys) await store.put(key, data);

    const files = await store.list();
    assert.deepEqual(files.map((file) => file.key).sort(), keys);
    assert.ok(files.every((file) => file.savedAt instanceof Date));
    assert.equal(s3.requests.filter((r) => r.name === "ListObjectsV2Command").length, 3);
  });

  it("lists nothing in an empty bucket", async () => {
    assert.deepEqual(await store.list(), []);
  });

  it("passes on other errors, such as a wrong key", async () => {
    const denied = Object.assign(new Error("Access Denied"), { name: "AccessDenied" });
    s3.send = async () => {
      throw denied;
    };

    await assert.rejects(store.get("a.bin"), denied);
    await assert.rejects(store.list(), denied);
  });
});

// Only when a test bucket is given, for example a local S3 server or an R2 test bucket:
//   TEST_S3_BUCKET, TEST_S3_REGION, TEST_S3_ENDPOINT, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
// Never point it at the real recordings bucket.
describe("S3 object store against a real bucket", { skip: !process.env.TEST_S3_BUCKET }, () => {
  it("saves, lists, reads and deletes a file", async () => {
    const store = createS3ObjectStore({
      bucket: process.env.TEST_S3_BUCKET,
      region: process.env.TEST_S3_REGION ?? "auto",
      endpoint: process.env.TEST_S3_ENDPOINT,
    });
    const key = `${randomUUID()}.bin`;
    const data = Buffer.from("locked audio");

    await store.put(key, data);
    try {
      assert.deepEqual(await store.get(key), data);
      assert.ok((await store.list()).some((file) => file.key === key));
    } finally {
      await store.remove(key);
    }
    assert.equal(await store.get(key), null);
  });
});
