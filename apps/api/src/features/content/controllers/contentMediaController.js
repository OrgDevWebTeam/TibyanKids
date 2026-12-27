import config from "../../../shared/settings/env.js";
import { randomUUID } from "node:crypto";
import Content from "../models/Content.js";
import AppError from "../../../shared/AppError.js";
import { contentMediaStorage } from "../../../shared/storage/contentMediaStorage.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { findChildInFamily } from "../../../shared/security/findChildInFamily.js";
import { eligibleForChild } from "../../tasks/services/contentLinking.js";
import { contentChildQuery } from "../validation/contentListValidation.js";
import { pipeline } from "node:stream/promises";

const STAFF = ["content_admin", "platform_admin", "reviewer"];

/** What the file really is, by its first bytes. */
function identifyMedia(file) {
  const { buffer, mimetype } = file;

  if (mimetype === "application/pdf" && buffer.subarray(0, 5).toString() === "%PDF-") {
    return "file";
  }

  if (
    mimetype === "video/mp4" &&
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString() === "ftyp"
  ) {
    return "video";
  }

  throw new AppError(400, "Only PDF files and MP4 videos are supported");
}

/** Saves a picture, video or file of the content. */
export async function uploadContentMedia(req, res) {
  if (config.nodeEnv !== "development" && config.contentMediaStore !== "s3") {
    throw new AppError(503, "Content media storage is not configured");
  }
  const existing = await Content.findById(req.params.id);

  if (!existing) {
    throw new AppError(404, "Content not found");
  }

  if (existing.status !== "draft") {
    throw new AppError(409, "Only draft content can be updated");
  }

  const format = identifyMedia(req.file);
  const storageKey = randomUUID();

  const material = {
    format,
    storageKey,
    mimeType: req.file.mimetype,
    size: req.file.size,
    fileName: req.file.originalname.slice(0, 200),
  };

  await contentMediaStorage.put(storageKey, req.file.buffer);

  let content;

  try {
    content = await inTransaction(async (session) => {
      const found = await Content.findById(req.params.id).session(session);

      if (!found) {
        throw new AppError(404, "Content not found");
      }

      if (found.status !== "draft") {
        throw new AppError(409, "Only draft content can be updated");
      }

      found.set("material", material);
      await found.save({ session });

      await recordAudit({
        actor: req.user,
        action: "content.updated",
        target: { type: "Content", id: found._id },
        meta: { field: "material" },
        session,
      });

      return found;
    });
  } catch (error) {
    if (!error.hasErrorLabel?.("UnknownTransactionCommitResult")) {
      await contentMediaStorage.remove(storageKey).catch(() => {});
    }

    throw error;
  }
  res.json({ status: "success", content });
}

/** Sends a file of the content. */
export async function getContentMedia(req, res) {
  const parsed = contentChildQuery.safeParse(req.query);

  if (!parsed.success) {
    throw new AppError(400, "Invalid child filter");
  }

  const { childId } = parsed.data;
  const content = await Content.findById(req.params.id);

  const live = content?.status === "published" && !content.hidden;
  if (!content || (!live && !STAFF.includes(req.user.role))) {
    throw new AppError(404, "Content not found");
  }

  if (childId !== undefined) {
    if (!["parent", "child"].includes(req.user.role)) {
      throw new AppError(400, "Invalid child filter");
    }

    const child = await findChildInFamily(req, childId);

    if (!eligibleForChild(content, child)) {
      throw new AppError(404, "Content not found");
    }
  }

  // The material's video or PDF, or else a planet lesson's video once it is ready
  const material = ["video", "file"].includes(content.material?.format) ? content.material : null;
  const media =
    material ??
    (content.video?.status === "ready" && content.video.storageKey
      ? { format: "video", ...content.video.toObject() }
      : null);

  if (!media) {
    throw new AppError(404, "Media not found");
  }

  const range = byteRange(req.get("range"));
  if (range === false) {
    throw new AppError(416, "The range is not valid");
  }

  const file = await contentMediaStorage.open(media.storageKey, range);

  if (!file) {
    throw new AppError(404, "Media not found");
  }

  if (!file.stream) {
    res.set("Content-Range", `bytes */${file.size}`);
    throw new AppError(416, "The range is not valid");
  }

  res.set("Cache-Control", "private, no-store");
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Accept-Ranges", "bytes");

  if (media.format === "file") {
    res.attachment("learning-material.pdf");
  }

  res.type(media.mimeType);
  if (range) {
    res.status(206).set("Content-Range", `bytes ${file.start}-${file.end}/${file.size}`);
  }
  res.set("Content-Length", String(file.end - file.start + 1));
  await pipeline(file.stream, res);
}

/** The bytes a player asks for; undefined for the whole file, false when it cannot be served. */
function byteRange(header) {
  if (!header) return undefined;
  const found = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!found || (found[1] === "" && found[2] === "")) return false;
  const [, from, to] = found;
  if (from === "") return { suffix: Number(to) };
  const start = Number(from);
  const end = to === "" ? undefined : Number(to);
  if (end !== undefined && end < start) return false;
  return { start, end };
}
