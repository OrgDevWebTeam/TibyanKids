import config from "../config/env.js";
import { randomUUID } from "node:crypto";
import Content from "../Models/Content.js";
import AppError from "../utils/AppError.js";
import { contentMediaStorage } from "../utils/contentMediaStorage.js";
import { inTransaction } from "../utils/inTransaction.js";
import { recordAudit } from "../utils/audit.js";
import { findChildInFamily } from "../utils/findChildInFamily.js";
import { eligibleForChild } from "../tasks/contentLinking.js";
import { contentChildQuery } from "../validations/contentValidation.js";

const STAFF = ["content_admin", "platform_admin", "reviewer"];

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

export async function getContentMedia(req, res) {
  const parsed = contentChildQuery.safeParse(req.query);

  if (!parsed.success) {
    throw new AppError(400, "Invalid child filter");
  }

  const { childId } = parsed.data;
  const content = await Content.findById(req.params.id);

  if (!content || (content.status !== "published" && !STAFF.includes(req.user.role))) {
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

  const material = content.material;

  if (!material || !["video", "file"].includes(material.format)) {
    throw new AppError(404, "Media not found");
  }

  const buffer = await contentMediaStorage.get(material.storageKey);

  if (!buffer) {
    throw new AppError(404, "Media not found");
  }

  res.set("Cache-Control", "private, no-store");
  res.set("X-Content-Type-Options", "nosniff");

  if (material.format === "file") {
    res.attachment("learning-material.pdf");
  }

  res.type(material.mimeType).send(buffer);
}
