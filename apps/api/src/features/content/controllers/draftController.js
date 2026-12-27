import mongoose from "mongoose";
import Content from "../models/Content.js";
import StoryTask from "../../tasks/models/StoryTask.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { contentMediaStorage } from "../../../shared/storage/contentMediaStorage.js";
import { publishedContentCache } from "../../../shared/database/readCaches.js";

// Drafts (tibyan v2, "content admin" · 13 · Drafts, 434-166010): "Delete this draft?" removes a draft
// for good, with its files: "You can't undo this." Only a draft, and only by the person who made it.
// A story's draft missions go with it, and so does its package. A mission that belongs to a story
// leaves the story's package. A file another version still uses is kept.
// docs/contracts/content-drafts.md

/** The stored files of a content item: its video and its learning material. */
const filesOf = (content) =>
  [content.video?.storageKey, content.material?.storageKey].filter(
    (key) => typeof key === "string" && key !== "",
  );

/** A draft the user made, or the reason it cannot be deleted. */
function ownDraft(found, user) {
  if (!found) throw new AppError(404, "Content not found");
  if (found.status !== "draft") throw new AppError(409, "Only a draft can be deleted");
  if (!found.createdBy?.equals(user._id)) {
    throw new AppError(403, "Only the person who made a draft can delete it");
  }
  return found;
}

/** Takes a mission out of the story package it belongs to, inside the transaction. */
async function leavePackage(mission, session) {
  const asSecond = await StoryTask.findOne({ secondTaskId: mission._id }).session(session);
  if (asSecond) {
    asSecond.secondTaskId = null;
    await asSecond.save({ session });
  }
  const asMain = await StoryTask.findOne({ taskId: mission._id }).session(session);
  if (!asMain) return;
  // A package always has its mission: without it, the draft package goes. The story stays, and
  // gets a new mission the next time its Mission step is saved.
  if (asMain.status !== "draft") {
    throw new AppError(409, "This task belongs to a published story package");
  }
  await asMain.deleteOne({ session });
}

/** Deletes a draft for good, with its missions and files. */
export async function deleteDraft(req, res) {
  const session = await mongoose.startSession();
  let removed = [];
  try {
    await session.withTransaction(async () => {
      const id = String(req.params.id);
      if (!mongoose.isValidObjectId(id)) throw new AppError(404, "Content not found");
      const found = ownDraft(
        await Content.findById(new mongoose.Types.ObjectId(id)).session(session),
        req.user,
      );
      const gone = [found];

      if (found.type === "story") {
        const story = await StoryTask.findOne({ storyId: found._id }).session(session);
        if (story) {
          if (story.status !== "draft") {
            throw new AppError(409, "This story's package is published");
          }
          // The story's own draft missions go with it; anything else stays
          const missions = await Content.find({
            _id: { $in: [story.taskId, story.secondTaskId].filter(Boolean) },
            status: "draft",
            createdBy: req.user._id,
          }).session(session);
          gone.push(...missions);
          await story.deleteOne({ session });
        }
      } else if (found.type === "task") {
        await leavePackage(found, session);
      }

      for (const item of gone) {
        await item.deleteOne({ session });
        await recordAudit({
          actor: req.user,
          action: "content.deleted",
          target: { type: "Content", id: item._id },
          session,
        });
      }
      removed = gone;
    });
  } finally {
    await session.endSession();
  }

  // The files go once the drafts are gone, unless another version still uses them
  const keys = [...new Set(removed.flatMap(filesOf))];
  for (const key of keys) {
    const used = await Content.exists({
      $or: [{ "video.storageKey": key }, { "material.storageKey": key }],
    });
    if (!used) await contentMediaStorage.remove(key).catch(() => {});
  }
  publishedContentCache.clear();

  res.json({ status: "success", deleted: removed.map((item) => String(item._id)) });
}
