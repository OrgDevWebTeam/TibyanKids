import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  registerParent,
  createChild,
} from "../../helpers/api.js";
import Child from "../../../src/features/children/models/Child.js";

describe("keeping the recording of a recitation (SEC-003, SEC-006)", () => {
  const audio = Buffer.from("the voice of a child");
  let folder;
  let parent;
  let child;
  let app;
  let AudioRecording;
  let audioStorage;
  let outcome; // what the fake AI answers

  before(async () => {
    // Set before the app starts, so recordings are kept, in a temporary folder
    folder = await mkdtemp(path.join(tmpdir(), "recordings-"));
    process.env.AUDIO_RETENTION_DAYS = "30";
    process.env.AUDIO_DIR = folder;
    process.env.AUDIO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    process.env.AUDIO_TOKEN_SECRET = randomBytes(32).toString("hex");
    await startTestApp();

    ({ default: app } = await import("../../../src/app.js"));
    ({ default: AudioRecording } =
      await import("../../../src/features/quran/models/AudioRecording.js"));
    ({ audioStorage } = await import("../../../src/shared/storage/childRecordings.js"));
    const { default: QuranAttempt } =
      await import("../../../src/features/quran/models/QuranAttempt.js");
    await Promise.all([AudioRecording.init(), QuranAttempt.init()]); // the unique indexes
    app.locals.aiClient = {
      async analyzeRecitation() {
        return outcome;
      },
    };
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  // Every test starts with a new parent, a child with consent, and nothing kept
  beforeEach(async () => {
    await rm(folder, { recursive: true, force: true });
    await AudioRecording.deleteMany();
    outcome = {
      kind: "result",
      result: {
        model: "test",
        modelVersion: "1",
        // Only a try a teacher may review is kept
        decision: "uncertain",
        quality: "ok",
        findings: [],
        processingMs: 1,
      },
    };
    parent = await registerParent();
    child = await createChild(parent.token);
    await consent("granted");
  });

  const consent = (status) =>
    api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status, policyVersion: "v1" },
    });

  const upload = (clientAttemptId = "rec-1") => {
    const form = new FormData();
    const fields = { clientAttemptId, surah: "1", ayah: "1", level: "beginner" };
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    form.set("audio", new Blob([audio], { type: "audio/webm;codecs=opus" }), "a.webm");
    return fetch(apiUrl(`/children/${child.id}/recitation-attempts`), {
      method: "POST",
      headers: { authorization: `Bearer ${parent.token}` },
      body: form,
    });
  };

  // The names of the kept files. A folder that does not exist yet has none.
  const keptFiles = () => readdir(folder).catch(() => []);
  const nothingIsKept = async () => {
    assert.deepEqual(await keptFiles(), []);
    assert.equal(await AudioRecording.countDocuments(), 0);
  };

  it("keeps it encrypted, with its owner and its delete date", async () => {
    const res = await upload();
    const { attempt } = await res.json();
    assert.equal(res.status, 201);

    const [saved] = await AudioRecording.find().select("+storageKey");
    assert.equal(String(saved.childId), child.id);
    assert.equal(String(saved.attemptId), attempt._id);
    assert.equal(saved.contentType, "audio/webm");
    assert.equal(saved.expiresAt - new Date(attempt.createdAt), 30 * 24 * 60 * 60 * 1000);

    assert.deepEqual(await keptFiles(), [saved.storageKey]);
    const file = await readFile(path.join(folder, saved.storageKey));
    assert.equal(file.includes(audio), false);
    assert.deepEqual(await audioStorage.read(saved.storageKey), audio);
  });

  it("never sends the file name to the client", async () => {
    const answer = await (await upload()).text();
    const [name] = await keptFiles();

    assert.equal(answer.includes(name), false);
  });

  it("keeps one recording when the upload is repeated, also at the same moment", async () => {
    await Promise.all([upload(), upload()]);
    await upload();

    assert.equal((await keptFiles()).length, 1);
    assert.equal(await AudioRecording.countDocuments(), 1);
  });

  it("never keeps a correct try, and keeps a wrong one", async () => {
    outcome.result.decision = "accepted";
    assert.equal((await upload()).status, 201);
    await nothingIsKept();

    outcome.result.decision = "error";
    assert.equal((await upload("rec-2")).status, 201);
    assert.equal((await keptFiles()).length, 1);
  });

  it("keeps nothing when the child must record again", async () => {
    outcome.result.quality = "too_noisy";
    await upload();
    await nothingIsKept();

    outcome = { kind: "record_again", code: "DECODE_FAILED" };
    await upload();
    await nothingIsKept();
  });

  it("keeps it when the AI failed and the attempt is uncertain", async () => {
    outcome.kind = "fallback";
    outcome.failure = "timeout";
    outcome.result.decision = "uncertain";

    assert.equal((await upload()).status, 201);
    assert.equal((await keptFiles()).length, 1);
  });

  it("keeps nothing when the child stops being active while it is being saved", async (t) => {
    t.mock.method(console, "error", () => {});
    const create = AudioRecording.create.bind(AudioRecording);
    t.mock.method(AudioRecording, "create", async (fields) => {
      await create(fields);
      await Child.updateOne({ _id: child.id }, { $set: { status: "pending_consent" } });
    });

    assert.equal((await upload()).status, 201);
    await nothingIsKept();
  });

  it("removes the file when the record cannot be saved", async (t) => {
    t.mock.method(console, "error", () => {});
    t.mock.method(AudioRecording, "create", async () => {
      throw new Error("database problem");
    });

    assert.equal((await upload()).status, 201);
    await nothingIsKept();
  });

  it("still gives the result when the file cannot be saved, and logs no file name", async (t) => {
    const log = t.mock.method(console, "error", () => {});
    await writeFile(folder, "a file where the folder should be");

    assert.equal((await upload()).status, 201);
    assert.equal(await AudioRecording.countDocuments(), 0);
    assert.equal(log.mock.callCount(), 1);
    assert.doesNotMatch(log.mock.calls[0].arguments.join(), /\.bin|recordings-/);
  });
});
