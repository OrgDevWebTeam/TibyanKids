// PATCH /content/:id/withdraw: the author takes back what waits for a reviewer, to change it. It is a
// draft again and any approval goes, so nothing a reviewer has not read can be published. A story
// comes back with its missions. Published content stays as it is.
import Content from "../models/Content.js";
import StoryTask from "../../tasks/models/StoryTask.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { teamView } from "../services/contentHelpers.js";

const WAITING = ["in_review", "approved"];

/** Takes back what the author sent to review, to change it. */
export async function withdrawContent(req, res) {
  const content = await inTransaction(async (session) => {
    const found = await Content.findById(req.params.id).session(session);
    if (!found) throw new AppError(404, "Content not found");
    if (["published", "archived"].includes(found.status)) {
      throw new AppError(409, "Published content cannot be taken back");
    }

    const pkg =
      found.type === "story"
        ? await StoryTask.findOne({ storyId: found._id }).session(session)
        : null;
    const missions = pkg
      ? await Content.find({
          _id: { $in: [pkg.taskId, pkg.secondTaskId].filter(Boolean) },
        }).session(session)
      : [];

    for (const item of [found, ...missions]) {
      if (!WAITING.includes(item.status)) continue;
      item.status = "draft";
      item.reviewRequired = true;
      item.reviewedBy = undefined;
      item.approvedAt = undefined;
      item.publishDate = undefined;
      item.submittedAt = undefined;
      item.updatedBy = req.user._id;
      await item.save({ session });
      await recordAudit({
        actor: req.user,
        action: "content.updated",
        target: { type: "Content", id: item._id },
        meta: { field: "status", reason: "withdrawn" },
        session,
      });
    }
    return found;
  });
  res.json({ status: "success", content: (await teamView([content]))[0] });
}
