import { describe, it, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import Content from "../../../src/features/content/models/Content.js";
import { startTestApp, stopTestApp, api, apiUrl, makeStaff } from "../../helpers/api.js";
import { videoKind } from "../../../src/features/content/services/planetVideos.js";
import { useVideoConverter } from "../../../src/shared/storage/videoConverter.js";
import {
  conversionsDone,
  failUnfinishedVideos,
} from "../../../src/features/content/controllers/planetVideoController.js";

// Add content · Faith and Manners (tibyan v2, "content admin"): a planet lesson in English and
// Arabic, with its Faith or Manners card, an optional video up to 200 MB in five kinds, and
// optional questions.

// The first bytes of each kind of video (synthetic files, not real videos)
const pad = (head) => Buffer.concat([head, Buffer.alloc(64)]);
const MP4 = pad(Buffer.from("\0\0\0\x18ftypisom\0\0\0\0isommp42", "latin1"));
const MOV = pad(Buffer.from("\0\0\0\x14ftypqt  \0\0\0\0qt  ", "latin1"));
const WEBM = pad(Buffer.from("\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01\x42\x82\x84webm", "latin1"));
const MKV = pad(Buffer.from("\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01\x42\x82\x88matroska", "latin1"));
const AVI = pad(Buffer.from("RIFF\0\0\0\0AVI LIST", "latin1"));

describe("the kind of a video, from its first bytes", () => {
  it("tells the five kinds apart and refuses the rest", () => {
    assert.equal(videoKind(MP4), "mp4");
    assert.equal(videoKind(MOV), "mov");
    assert.equal(videoKind(WEBM), "webm");
    assert.equal(videoKind(MKV), "mkv");
    assert.equal(videoKind(AVI), "avi");
    assert.equal(videoKind(pad(Buffer.from("%PDF-1.4"))), null);
    assert.equal(videoKind(Buffer.from("short")), null);
  });
});

describe("adding a planet lesson", () => {
  let author;
  let mediaDir;

  const faithLesson = (overrides = {}) => ({
    title: "Saying Bismillah",
    type: "lesson",
    ageBand: "6-8",
    level: "beginner",
    language: "en",
    domain: "faith",
    pillars: ["faith"],
    arabic: { title: "قول بسم الله" },
    faith: {
      source: "hadith",
      reference: "Sahih al-Bukhari 5376",
      learns: { en: "We say Bismillah before we eat.", ar: "نقول بسم الله قبل أن نأكل." },
    },
    ...overrides,
  });
  const mannersLesson = (overrides = {}) => ({
    ...faithLesson(),
    title: "Kind words",
    domain: "character",
    pillars: ["character"],
    arabic: { title: "كلمات لطيفة" },
    faith: undefined,
    manners: {
      place: "home",
      situation: { en: "Your brother is sad after school.", ar: "أخوك حزين بعد المدرسة." },
      goodManner: { en: "Say kind words and listen to him.", ar: "قل له كلمات لطيفة." },
    },
    ...overrides,
  });
  const questions = {
    format: "faith",
    title: { en: "Saying Bismillah", ar: "قول بسم الله" },
    questions: [
      {
        code: "q1",
        prompt: { en: "What do we say before we eat?", ar: "ماذا نقول قبل أن نأكل؟" },
        choices: [
          { code: "a", label: { en: "Bismillah", ar: "بسم الله" } },
          { code: "b", label: { en: "Goodbye", ar: "مع السلامة" } },
        ],
        answer: "a",
      },
    ],
  };

  const create = (body) => api("/content", { method: "POST", token: author.token, body });
  const submit = (id) =>
    api(`/content/${id}/submit-review`, { method: "PATCH", token: author.token });
  const problemsOf = async (id) => (await submit(id)).json.problems?.map((p) => p.code);
  const upload = async (id, data, fileName, fields = {}) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    form.append("file", new Blob([data]), fileName);
    const res = await fetch(apiUrl(`/content/${id}/video`), {
      method: "PUT",
      headers: { authorization: `Bearer ${author.token}` },
      body: form,
    });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };

  before(async () => {
    mediaDir = await mkdtemp(path.join(tmpdir(), "tibyan-planet-"));
    process.env.CONTENT_MEDIA_DIR = mediaDir;
    process.env.CONTENT_MEDIA_STORE = "local";
    delete process.env.FFMPEG_PATH;
    await startTestApp();
    author = await makeStaff("content_admin");
  });

  after(async () => {
    await stopTestApp();
    await rm(mediaDir, { recursive: true, force: true });
  });

  afterEach(() => useVideoConverter());

  it("saves a Faith lesson in both languages with no time and no competency", async () => {
    const res = await create(faithLesson());
    assert.equal(res.status, 201, JSON.stringify(res.json));
    const saved = res.json.content;
    assert.equal(saved.arabic.title, "قول بسم الله");
    assert.equal(saved.faith.source, "hadith");
    assert.equal(saved.faith.learns.ar, "نقول بسم الله قبل أن نأكل.");
    assert.equal(saved.estimatedMinutes, undefined);
    assert.equal(saved.reviewRequired, true);
    assert.equal((await submit(saved._id)).status, 200);
  });

  it("saves a Manners lesson, and keeps each card on its own planet", async () => {
    const res = await create(mannersLesson());
    assert.equal(res.status, 201, JSON.stringify(res.json));
    assert.equal(res.json.content.manners.place, "home");
    assert.equal((await submit(res.json.content._id)).status, 200);

    assert.equal((await create(mannersLesson({ faith: faithLesson().faith }))).status, 400);
    assert.equal((await create(faithLesson({ faith: { source: "poem" } }))).status, 400);
    assert.equal((await create(mannersLesson({ manners: { place: "park" } }))).status, 400);
  });

  it("still needs a time for an older kind of lesson", async () => {
    const res = await create(faithLesson({ faith: undefined, arabic: undefined }));
    assert.equal(res.status, 400);
    assert.match(JSON.stringify(res.json), /Estimated minutes is required/);
  });

  it("lists everything an empty Faith or Manners card lacks", async () => {
    const faith = await create(faithLesson({ arabic: { title: null }, faith: {} }));
    assert.deepEqual(await problemsOf(faith.json.content._id), [
      "arabic_title_missing",
      "faith_source_missing",
      "faith_reference_missing",
      "faith_learns_missing",
    ]);

    const manners = await create(
      mannersLesson({ manners: { situation: { en: "Your brother is sad." } } }),
    );
    assert.deepEqual(await problemsOf(manners.json.content._id), [
      "manners_place_missing",
      "manners_situation_missing",
      "manners_good_manner_missing",
    ]);
  });

  it("keeps questions with the lesson, or none", async () => {
    const res = await create(faithLesson({ material: questions }));
    assert.equal(res.status, 201, JSON.stringify(res.json));
    assert.equal(res.json.content.material.questions.length, 1);

    const changed = await api(`/content/${res.json.content._id}`, {
      method: "PATCH",
      token: author.token,
      body: { material: null },
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.json));
    assert.equal(changed.json.content.material, null);
  });

  it("keeps an MP4, MOV or WebM video as it is, and plays it in pieces", async () => {
    const { json } = await create(faithLesson({ material: questions }));
    const id = json.content._id;

    for (const [data, name, type] of [
      [MOV, "lesson.mov", "video/quicktime"],
      [WEBM, "lesson.webm", "video/webm"],
      [MP4, "saying-bismillah.mp4", "video/mp4"],
    ]) {
      const res = await upload(id, data, name, { durationSeconds: "90" });
      assert.equal(res.status, 200, JSON.stringify(res.json));
      assert.equal(res.json.content.video.status, "ready");
      assert.equal(res.json.content.video.mimeType, type);
    }
    const { video, material } = (await Content.findById(id)).toObject();
    assert.equal(video.fileName, "saying-bismillah.mp4");
    assert.equal(video.durationSeconds, 90);
    assert.equal(video.size, MP4.length);
    assert.equal(material.format, "faith");

    const headers = { authorization: `Bearer ${author.token}` };
    const whole = await fetch(apiUrl(`/content/${id}/media`), { headers });
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get("accept-ranges"), "bytes");
    assert.deepEqual(Buffer.from(await whole.arrayBuffer()), MP4);

    const part = await fetch(apiUrl(`/content/${id}/media`), {
      headers: { ...headers, range: "bytes=4-11" },
    });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), `bytes 4-11/${MP4.length}`);
    assert.equal(Buffer.from(await part.arrayBuffer()).toString("latin1"), "ftypisom");

    const last = await fetch(apiUrl(`/content/${id}/media`), {
      headers: { ...headers, range: "bytes=-4" },
    });
    assert.equal(last.status, 206);
    assert.equal((await last.arrayBuffer()).byteLength, 4);

    const past = await fetch(apiUrl(`/content/${id}/media`), {
      headers: { ...headers, range: `bytes=${MP4.length + 10}-` },
    });
    assert.equal(past.status, 416);
  });

  it("refuses what is not one of the five kinds, and a video on other content", async () => {
    const { json } = await create(faithLesson());
    const text = await upload(json.content._id, pad(Buffer.from("not a video")), "x.mp4");
    assert.equal(text.status, 415);

    const task = await create({
      title: "Smile",
      type: "task",
      ageBand: "6-8",
      domain: "character",
    });
    assert.equal((await upload(task.json.content._id, MP4, "x.mp4")).status, 409);
  });

  it("refuses AVI and MKV when the server has no ffmpeg", async () => {
    const { json } = await create(faithLesson());
    const res = await upload(json.content._id, AVI, "lesson.avi");
    assert.equal(res.status, 415);
    assert.match(res.json.message, /Upload MP4, MOV or WebM/);
  });

  it("turns AVI and MKV into MP4 in the background", async (t) => {
    // Held until the test has seen the video "processing", so the order never depends on speed
    let finish;
    const held = new Promise((resolve) => {
      finish = resolve;
    });
    t.after(finish);
    useVideoConverter(async ({ output }) => {
      await held;
      await writeFile(output, MP4);
      return { durationSeconds: 75 };
    });
    const { json } = await create(mannersLesson());
    const id = json.content._id;

    const res = await upload(id, MKV, "kind-words.mkv");
    assert.equal(res.status, 202, JSON.stringify(res.json));
    assert.equal(res.json.content.video.status, "processing");
    assert.deepEqual(await problemsOf(id), ["video_not_ready"]);

    finish();
    await conversionsDone();
    const { video } = (await Content.findById(id)).toObject();
    assert.equal(video.status, "ready");
    assert.equal(video.mimeType, "video/mp4");
    assert.equal(video.durationSeconds, 75);
    assert.equal(video.fileName, "kind-words.mkv");
    assert.equal((await submit(id)).status, 200);
  });

  it("marks a video that could not be converted, or was cut by a restart, as failed", async () => {
    useVideoConverter(async () => {
      throw new Error("broken file");
    });
    const { json } = await create(faithLesson());
    const id = json.content._id;
    assert.equal((await upload(id, AVI, "lesson.avi")).status, 202);
    await conversionsDone();
    assert.equal((await Content.findById(id)).video.status, "failed");
    assert.deepEqual(await problemsOf(id), ["video_not_ready"]);

    await Content.updateOne({ _id: id }, { $set: { "video.status": "processing" } });
    await failUnfinishedVideos();
    assert.equal((await Content.findById(id)).video.status, "failed");
  });
});

describe("publishing what Add content makes", () => {
  it("lets a mission or a planet lesson be published with no competency", async () => {
    const [author, reviewer] = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
    const published = (fields) =>
      new Content({
        ageBand: "6-8",
        status: "published",
        createdBy: author,
        reviewedBy: reviewer,
        approvedAt: new Date(),
        ...fields,
      })
        .validate()
        .then(
          () => undefined,
          (error) => error,
        );

    assert.equal(await published({ title: "Smile", type: "task", domain: "character" }), undefined);
    assert.equal(
      await published({
        title: "Saying Bismillah",
        type: "lesson",
        domain: "faith",
        level: "beginner",
        faith: { source: "hadith" },
      }),
      undefined,
    );
    const older = await published({
      title: "Older lesson",
      type: "lesson",
      domain: "faith",
      level: "beginner",
      estimatedMinutes: 5,
    });
    assert.match(older?.message ?? "", /competency/);
  });
});
