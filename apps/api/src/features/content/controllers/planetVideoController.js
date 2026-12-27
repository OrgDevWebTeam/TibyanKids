// The video of a planet lesson or a story (Add content · "Video · optional" and "Story video ·
// optional"): PUT /content/:id/video. MP4, MOV and WebM are kept as they are. AVI and MKV are
// answered at once as "processing", turned into MP4 in the background, then become "ready" (or
// "failed", to upload again).
import { randomUUID } from "node:crypto";
import { open, rm, stat } from "node:fs/promises";
import path from "node:path";
import config from "../../../shared/settings/env.js";
import Content from "../models/Content.js";
import AppError from "../../../shared/AppError.js";
import { contentMediaStorage } from "../../../shared/storage/contentMediaStorage.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { canConvertVideos, convertToMp4 } from "../../../shared/storage/videoConverter.js";
import { VIDEO_KINDS, VIDEO_SNIFF_BYTES, videoKind } from "../services/planetVideos.js";
import { VIDEO_UPLOAD_DIR } from "../../../shared/middleware/planetVideoUpload.js";

const EDITABLE = ["draft", "rejected"];

const UPLOAD_ROOT = path.resolve(VIDEO_UPLOAD_DIR);
const RANDOM_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The upload's temporary file. The path is built here from our own folder and the random name the
 * upload gave the file (shared/middleware/planetVideoUpload.js), and checked to stay in that folder, so
 * nothing the sender wrote can lead it elsewhere.
 */
function uploadedFile(file) {
  const name = String(file?.filename ?? "");
  if (!RANDOM_NAME.test(name)) throw new AppError(400, "Invalid video upload");
  const filePath = path.resolve(UPLOAD_ROOT, name);
  if (!filePath.startsWith(UPLOAD_ROOT + path.sep)) {
    throw new AppError(400, "Invalid video upload");
  }
  return filePath;
}

async function firstBytes(filePath) {
  const file = await open(filePath, "r");
  try {
    const head = Buffer.alloc(VIDEO_SNIFF_BYTES);
    const { bytesRead } = await file.read(head, 0, VIDEO_SNIFF_BYTES, 0);
    return head.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

/** The length the browser read, in whole seconds, or null. */
function durationOf(body) {
  const seconds = Number(body?.durationSeconds);
  return Number.isFinite(seconds) && seconds >= 0 && seconds <= 86400 ? Math.round(seconds) : null;
}

/** The planet lesson or story, still open for changes, or an error. */
async function editableLesson(id, session) {
  const found = await Content.findById(id).session(session ?? null);
  if (!found) throw new AppError(404, "Content not found");
  if (!EDITABLE.includes(found.status)) {
    throw new AppError(409, "Only draft or rejected content can be updated");
  }
  const planetLesson = found.type === "lesson" && Boolean(found.faith || found.manners);
  if (!planetLesson && found.type !== "story") {
    throw new AppError(409, "Only stories and Faith and Manners lessons have a video");
  }
  return found;
}

/** Saves the video on the lesson, with its audit event, in one transaction. */
function saveVideo(req, video) {
  return inTransaction(async (session) => {
    const found = await editableLesson(req.params.id, session);
    found.set("video", video);
    found.updatedBy = req.user._id;
    await found.save({ session });
    await recordAudit({
      actor: req.user,
      action: "content.updated",
      target: { type: "Content", id: found._id },
      meta: { field: "video" },
      session,
    });
    return found;
  });
}

// One conversion at a time, so a few big videos cannot take all the server's processors
let queue = Promise.resolve();

/** Turns the upload into MP4 and keeps it, unless another video was uploaded in the meantime. */
async function convertLater({ contentId, input, kind, uploadedAt }) {
  const output = `${input}.mp4`;
  const storageKey = randomUUID();
  let stored = false;
  try {
    const { durationSeconds } = await convertToMp4({ input, output, kind });
    await contentMediaStorage.putFile(storageKey, output);
    stored = true;
    const { size } = await stat(output);
    const { modifiedCount } = await Content.updateOne(
      { _id: contentId, "video.uploadedAt": uploadedAt, "video.status": "processing" },
      {
        $set: {
          "video.storageKey": storageKey,
          "video.mimeType": "video/mp4",
          "video.size": size,
          "video.durationSeconds": durationSeconds,
          "video.status": "ready",
        },
      },
    );
    if (modifiedCount === 0) await contentMediaStorage.remove(storageKey).catch(() => {});
  } catch (error) {
    console.error("A planet video could not be converted:", error.message);
    if (stored) await contentMediaStorage.remove(storageKey).catch(() => {});
    await Content.updateOne(
      { _id: contentId, "video.uploadedAt": uploadedAt, "video.status": "processing" },
      { $set: { "video.status": "failed" } },
    ).catch(() => {});
  } finally {
    await rm(input, { force: true });
    await rm(output, { force: true });
  }
}

export async function uploadPlanetVideo(req, res) {
  const input = uploadedFile(req.file);
  let keepInput = false;
  try {
    if (config.nodeEnv !== "development" && config.contentMediaStore !== "s3") {
      throw new AppError(503, "Content media storage is not configured");
    }
    await editableLesson(req.params.id);

    const kind = videoKind(await firstBytes(input));
    if (!kind) throw new AppError(415, "Upload an MP4, MOV, WebM, AVI or MKV video");
    const { mimeType, convert } = VIDEO_KINDS[kind];
    if (convert && !canConvertVideos()) {
      throw new AppError(
        415,
        "This server cannot change AVI or MKV videos yet. Upload MP4, MOV or WebM",
      );
    }

    const video = {
      fileName: req.file.originalname.slice(0, 200),
      durationSeconds: durationOf(req.body),
      uploadedAt: new Date(),
    };

    if (convert) {
      const content = await saveVideo(req, { ...video, status: "processing" });
      keepInput = true;
      const job = { contentId: content._id, input, kind, uploadedAt: video.uploadedAt };
      queue = queue.then(() => convertLater(job));
      return res.status(202).json({ status: "success", content });
    }

    const storageKey = randomUUID();
    await contentMediaStorage.putFile(storageKey, input);
    let content;
    try {
      content = await saveVideo(req, {
        ...video,
        storageKey,
        mimeType,
        size: req.file.size,
        status: "ready",
      });
    } catch (error) {
      if (!error.hasErrorLabel?.("UnknownTransactionCommitResult")) {
        await contentMediaStorage.remove(storageKey).catch(() => {});
      }
      throw error;
    }
    res.json({ status: "success", content });
  } finally {
    if (!keepInput) await rm(input, { force: true });
  }
}

/** Waits for the conversions already started (tests). */
// Content editor: the bin on the video row. The video only leaves this draft. Its file stays, because
// a published version made from the same draft may still play it.
export async function removePlanetVideo(req, res) {
  const content = await inTransaction(async (session) => {
    const found = await editableLesson(req.params.id, session);
    if (!found.video) return found;
    found.set("video", undefined);
    found.updatedBy = req.user._id;
    await found.save({ session });
    await recordAudit({
      actor: req.user,
      action: "content.updated",
      target: { type: "Content", id: found._id },
      meta: { field: "video" },
      session,
    });
    return found;
  });
  res.json({ status: "success", content });
}

export const conversionsDone = () => queue;

/**
 * A restart stops the conversions running then. Their videos are marked "failed", so the author
 * sees to upload them again instead of waiting forever.
 */
export async function failUnfinishedVideos() {
  await Content.updateMany(
    { "video.status": "processing" },
    { $set: { "video.status": "failed" } },
  );
}
