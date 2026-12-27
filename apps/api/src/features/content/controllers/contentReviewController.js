import { inTransaction } from "../../../shared/database/inTransaction.js";
import { byHand, mappingsFor, publicationBlock } from "../services/publication.js";
import Content from "../models/Content.js";
import StoryTask from "../../tasks/models/StoryTask.js";
import { publishReadyPackages } from "../../tasks/services/storyTaskService.js";
import User from "../../accounts/models/User.js";
import { tellAuthor, tellReviewer } from "../services/contentNotices.js";
import { contentProblems } from "../services/contentProblems.js";
import { REVIEWER_ROLES } from "../services/reviewRules.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { publishedContentCache } from "../../../shared/database/readCaches.js";
import {
  assertCompetenciesUsable,
  lineageFilter,
  teamViewOne,
  EDITABLE,
  withdrawn,
  findForChange,
  notReady,
} from "../services/contentHelpers.js";

/** GET /content/:id/problems: what is missing, to show before anyone presses submit or publish. */
export async function getContentProblems(req, res) {
  const content = await Content.findById(req.params.id);
  if (!content) throw new AppError(404, "Content not found");

  // Nothing is missing from content that is, or was, published
  const done = ["published", "archived"].includes(content.status);
  const publish = done ? [] : contentProblems(content, "publish");
  if (content.status === "approved" && !publish.length) {
    const block = publicationBlock(content, await mappingsFor([content]));
    if (block)
      publish.push({
        code: block,
        field: block === "mapping" ? "competencies" : "publishDate",
        message: "Publication blocked: " + block,
      });
  }
  res.json({
    status: "success",
    submit: done ? [] : contentProblems(content, "submit"),
    publish,
  });
}

// Sends a draft to review, or rejected content again after it was fixed
export async function submitForReview(req, res) {
  let problems = [];
  const content = await inTransaction(async (session) => {
    const found = await findForChange(req.params.id, session);

    if (!EDITABLE.includes(found.status)) {
      throw new AppError(409, "Only draft or rejected content can be submitted for review");
    }
    problems = contentProblems(found, "submit");
    if (problems.length > 0) return null;

    found.status = "in_review";
    found.reviewRequired = true;
    found.submittedAt = new Date();
    await found.save({ session });

    await recordAudit({
      actor: req.user,
      action: "content.submitted",
      target: { type: "Content", id: found._id },
      session,
    });
    await tellReviewer({ content: found, actorId: req.user._id, session });
    return found;
  });

  if (!content) return notReady(res, problems);
  res.json({ status: "success", content: await teamViewOne(content) });
}

/** GET /content/reviewers: who can be chosen as a reviewer, by name. Never their email. */
export async function listReviewers(req, res) {
  const users = await User.find({ role: { $in: REVIEWER_ROLES }, status: "active" })
    .select("name role")
    .sort({ name: 1 })
    .lean();

  res.json({
    status: "success",
    reviewers: users.map((user) => ({ id: user._id, name: user.name, role: user.role })),
  });
}

/** PATCH /content/:id/reviewer: chooses or changes the reviewer, until the content is approved. */
export async function assignReviewer(req, res) {
  const { reviewerId } = req.body;

  const content = await inTransaction(async (session) => {
    const found = await findForChange(req.params.id, session);

    if (![...EDITABLE, "in_review"].includes(found.status)) {
      throw new AppError(409, "The reviewer can only be changed before the content is approved");
    }

    if (reviewerId) {
      const reviewer = await User.exists({
        _id: { $eq: String(reviewerId) },
        role: { $in: REVIEWER_ROLES },
        status: "active",
      }).session(session);
      if (!reviewer) throw new AppError(400, "This person cannot review content");
      if (found.createdBy.equals(reviewerId)) {
        throw new AppError(409, "The author cannot review their own content");
      }
    }

    const isNewReviewer = !found.assignedReviewer?.equals(reviewerId);
    found.assignedReviewer = reviewerId ?? undefined;
    // Not an edit of the content: "saved 2 minutes ago" must not change
    await found.save({ session, timestamps: false });

    await recordAudit({
      actor: req.user,
      action: "content.reviewer_changed",
      target: { type: "Content", id: found._id },
      session,
    });
    // Before it is submitted there is nothing to review yet: submitting tells them
    if (found.status === "in_review" && isNewReviewer) {
      await tellReviewer({ content: found, actorId: req.user._id, session });
    }
    return found;
  });

  res.json({ status: "success", content: await teamViewOne(content) });
}

export async function approveContent(req, res) {
  const content = await inTransaction(async (session) => {
    const found = await findForChange(req.params.id, session);

    if (found.status !== "in_review") {
      throw new AppError(409, "Only content that is in review can be approved");
    }
    // Not approved here: the denied attempt is written below, outside this transaction
    if (found.createdBy.equals(req.user._id)) return null;

    found.status = "approved";
    found.reviewedBy = req.user._id;
    found.approvedAt = new Date();
    found.publishDate = req.body.publishDate ?? undefined;
    if (req.body.note)
      await Content.updateOne(
        { _id: found._id },
        {
          $push: {
            reviewComments: { body: req.body.note, by: req.user._id, at: found.approvedAt },
          },
        },
        { session, timestamps: false },
      );
    found.rejection = undefined;
    await found.save({ session });

    await recordAudit({
      actor: req.user,
      action: "content.approved",
      meta: { field: "publishDate", reason: req.body.publishDate ?? "by hand" },
      target: { type: "Content", id: found._id },
      session,
    });
    await tellAuthor({
      content: found,
      type: "content_approved",
      actorId: req.user._id,
      session,
    });
    return found;
  });

  if (!content) {
    try {
      await recordAudit({
        actor: req.user,
        action: "access.denied",
        target: { type: "Content", id: req.params.id },
        result: "denied",
        meta: { reason: "Self-approval" },
      });
    } catch (error) {
      console.error("Failed to record audit event:", error.message);
    }

    throw new AppError(403, "You cannot approve content you created");
  }

  res.json({ status: "success", content: await teamViewOne(content) });
}

// Sends content back to its author with notes. Approved content can be sent back too, until it is
// published: that takes the approval away.
export async function rejectContent(req, res) {
  const content = await inTransaction(async (session) => {
    const found = await findForChange(req.params.id, session);

    if (!["in_review", "approved"].includes(found.status)) {
      throw new AppError(409, "Only content that is in review or approved can be rejected");
    }

    found.status = "rejected";
    found.reviewedBy = undefined;
    found.approvedAt = undefined;
    found.publishDate = undefined;
    found.rejection = { notes: req.body.notes, by: req.user._id, at: new Date() };
    await found.save({ session });

    // The notes are free text, so they are never copied to the audit log
    await recordAudit({
      actor: req.user,
      action: "content.rejected",
      target: { type: "Content", id: found._id },
      session,
    });
    await tellAuthor({
      content: found,
      type: "content_rejected",
      actorId: req.user._id,
      session,
    });
    return found;
  });

  res.json({ status: "success", content: await teamViewOne(content) });
}

/** Refuses content whose status, review or competencies do not allow publishing. */
async function assertPublishable(content, user, session) {
  if (content.status === "approved" || user.role === "reviewer" || content.publishDate) {
    const found = publicationBlock(content, await mappingsFor([content], session));
    const block = user.role === "reviewer" ? byHand(found) : found;
    if (block) throw new AppError(409, "Publication blocked: " + block);
    return;
  }
  if (content.status === "in_review" && !content.approvedAt) {
    throw new AppError(409, "Review is pending");
  }
  // Also protects a draft already in progress when its source was withdrawn
  if (content.previousVersion && (await withdrawn(content.previousVersion, session))) {
    throw new AppError(409, "Withdrawn content requires a fresh approval");
  }
  await assertCompetenciesUsable(content);
}

/** Only one version is live: archives the older published ones, and gives them back. */
async function archiveOlderVersions(content, user, session) {
  const older = await Content.find({
    ...lineageFilter(content.rootId ?? content._id),
    _id: { $ne: content._id },
    status: "published",
  }).session(session);
  for (const previous of older) {
    previous.status = "archived";
    await previous.save({ session });
    await recordAudit({
      actor: user,
      action: "content.archived",
      target: { type: "Content", id: previous._id },
      session,
    });
  }
  return older;
}

/** Makes the content live and tells its author; gives back what is still missing, if anything. */
async function publishNow(content, user, session) {
  if (content.status === "rejected") {
    throw new AppError(409, "Rejected content must be fixed and approved before publishing");
  }
  // "in_review" is for content approved before the "approved" status existed
  if (!["draft", "in_review", "approved"].includes(content.status)) {
    throw new AppError(409, "Only draft or approved content can be published");
  }
  const audit = {
    actor: user,
    action: "content.published",
    target: { type: "Content", id: content._id },
    session,
  };
  const problems = contentProblems(content, "publish");
  if (problems.length > 0) {
    await recordAudit({ ...audit, result: "failure" });
    return problems;
  }
  await assertPublishable(content, user, session);
  const older = await archiveOlderVersions(content, user, session);

  if (older.some((previous) => previous.hidden)) content.hidden = true;
  content.status = "published";
  content.publishedAt = new Date();
  content.publishedBy = user._id;
  await content.save({ session });
  await recordAudit(audit);
  await publishReadyPackages({ content, user, session });
  await tellAuthor({ content, type: "content_published", actorId: user._id, session });
  return [];
}

/** Publishes a version, or answers what is missing from it. */
export async function publishContent(req, res) {
  let content;
  let problems;
  try {
    problems = await inTransaction(async (session) => {
      content = await Content.findById(req.params.id).session(session);
      if (!content) throw new AppError(404, "Content not found");
      return publishNow(content, req.user, session);
    });
  } catch (error) {
    if (content) {
      await recordAudit({
        actor: req.user,
        action: "content.published",
        result: "failure",
        target: { type: "Content", id: content._id },
      });
    }
    throw error;
  }
  if (problems.length > 0) return notReady(res, problems);

  // After the transaction: what readers may see has changed
  publishedContentCache.clear();
  res.json({ status: "success", content: await teamViewOne(content) });
}

export async function archiveVersion(found, actor, session) {
  found.status = "archived";
  await found.save({ session });
  await recordAudit({
    actor,
    action: "content.archived",
    target: { type: "Content", id: found._id },
    session,
  });
}

/**
 * What goes with published content when it is removed: its newer version still being worked on, or it
 * would come back once approved, and a story's own tasks.
 */
async function goesWith(found, session) {
  const inProgress = await Content.find({
    ...lineageFilter(found.rootId ?? found._id),
    status: { $in: ["draft", "in_review", "approved", "rejected"] },
  }).session(session);
  if (found.type !== "story") return inProgress;
  const stories = [found, ...inProgress].map((item) => item._id);
  const packages = await StoryTask.find({ storyId: { $in: stories } }).session(session);
  const tasks = await Content.find({
    _id: { $in: packages.flatMap((pkg) => [pkg.taskId, pkg.secondTaskId]).filter(Boolean) },
    status: { $ne: "archived" },
  }).session(session);
  return [...inProgress, ...tasks];
}

/** DELETE /content/:id: takes it away from children for good. Published content stays until then. */
export async function archiveContent(req, res) {
  const content = await inTransaction(async (session) => {
    const found = await Content.findById(req.params.id).session(session);

    if (!found) {
      throw new AppError(404, "Content not found");
    }

    if (found.status === "archived") {
      return found;
    }

    const others = found.status === "published" ? await goesWith(found, session) : [];
    for (const item of [found, ...others]) await archiveVersion(item, req.user, session);

    return found;
  });

  publishedContentCache.clear();

  res.json({ status: "success", content });
}
