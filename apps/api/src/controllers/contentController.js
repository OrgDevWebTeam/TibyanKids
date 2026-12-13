import mongoose from "mongoose";
import Competency from "../Models/Competency.js";
import Content, { alwaysNeedsReview } from "../Models/Content.js";
import User from "../Models/User.js";
import { eligibleForChild } from "../tasks/contentLinking.js";
import { REVIEWER_ROLES } from "../constants/index.js";
import { tellAuthor } from "../content/contentNotices.js";
import AppError from "../utils/AppError.js";
import { recordAudit } from "../utils/audit.js";
import { findChildInFamily } from "../utils/findChildInFamily.js";
import { contentChildQuery, listContentQuery } from "../validations/contentValidation.js";
import { publishedContentCache } from "../utils/readCaches.js";

const CAN_SEE_ALL = ["content_admin", "platform_admin", "reviewer"];

async function assertCompetenciesUsable(ids) {
  const unique = [...new Set(ids)];
  const found = await Competency.countDocuments({
    _id: { $in: unique },
    active: true,
  });

  if (found !== unique.length) {
    throw new AppError(400, "One or more competencies do not exist or are inactive");
  }
}

// Runs the work in a transaction, so a change and its audit event are saved together or not at all.
async function inTransaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

// Every version of a piece of content: the root itself and everything pointing to it
const lineageFilter = (rootId) => ({ $or: [{ rootId }, { _id: rootId }] });

// A parent can ask for what suits one of their children (API-006). Returns that child, or null when
// no childId was given. The child must be in the parent's family. Staff have no children, so the
// content team cannot use it (they have the ageBand filter).
async function childForRequest(req, childId) {
  if (childId === undefined) return null;
  if (!["parent", "child"].includes(req.user.role)) {
    throw new AppError(400, "childId can only be used by a parent");
  }
  return findChildInFamily(req, childId);
}

// Staff and reviewers must see their changes at once, so only what everyone else reads (published
// content) is cached. The permission checks still run on every request.
function readContent(user, keyParts, load) {
  if (CAN_SEE_ALL.includes(user.role)) return load();
  return publishedContentCache.getOrLoad(JSON.stringify(keyParts), load);
}

// What the content team gets: the content, with the names of who edited it last, who should
// review it and who rejected it.
// A person is null when nobody is known (older content, or an account that no longer exists).
async function teamView(contents) {
  const ids = contents.flatMap((content) => [
    content.updatedBy,
    content.assignedReviewer,
    content.rejection?.by,
  ]);
  const users = await User.find({ _id: { $in: ids.filter(Boolean) } })
    .select("name")
    .lean();
  const byId = new Map(users.map((user) => [String(user._id), user]));
  const person = (id) => {
    const user = byId.get(String(id));
    return user ? { id: user._id, name: user.name } : null;
  };

  return contents.map((content) => {
    const { notes, by, at } = content.rejection ?? {};
    return {
      ...content.toJSON(),
      updatedBy: person(content.updatedBy),
      assignedReviewer: person(content.assignedReviewer),
      rejection: content.rejection ? { notes: [...notes], by: person(by), at } : null,
    };
  });
}

const teamViewOne = async (content) => (await teamView([content]))[0];

// Families and teachers read published content, but never who on the team worked on it
const HIDDEN_FROM_READERS = "-updatedBy -assignedReviewer -rejection";

// The author can still change these. Rejected content is fixed, then sent to review again.
const EDITABLE = ["draft", "rejected"];

export async function listContent(req, res) {
  const { page, limit, status, childId, ...filters } = listContentQuery.parse(req.query);
  const child = await childForRequest(req, childId);

  const filter = { ...filters };
  const isTeam = CAN_SEE_ALL.includes(req.user.role);

  if (isTeam) {
    if (status) filter.status = status;
  } else {
    filter.status = "published";
  }

  if (child) {
    // Only the child's age band. Asking for another band as well leaves nothing to show.
    if (filter.ageBand && filter.ageBand !== child.ageBand) {
      return res.json({ status: "success", total: 0, page, pages: 0, items: [] });
    }
    filter.ageBand = child.ageBand;
  }

  const { items, total } = await readContent(req.user, ["list", filter, page, limit], async () => {
    const [found, count] = await Promise.all([
      Content.find(filter)
        .select(isTeam ? "" : HIDDEN_FROM_READERS)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Content.countDocuments(filter),
    ]);
    return { items: found, total: count };
  });

  res.json({
    status: "success",
    total,
    page,
    pages: Math.ceil(total / limit),
    items: isTeam ? await teamView(items) : items,
  });
}

export async function getContent(req, res) {
  const { childId } = contentChildQuery.parse(req.query);
  const child = await childForRequest(req, childId);
  const isTeam = CAN_SEE_ALL.includes(req.user.role);
  const content = await readContent(req.user, ["one", req.params.id], () =>
    Content.findById(req.params.id).select(isTeam ? "" : HIDDEN_FROM_READERS),
  );

  const visible = content && (content.status === "published" || isTeam);

  // For a child, the same answer as content that does not exist
  if (!visible || (child && !eligibleForChild(content, child))) {
    throw new AppError(404, "Content not found");
  }

  res.json({ status: "success", content: isTeam ? await teamViewOne(content) : content });
}

export async function createContent(req, res) {
  if (req.body.competencies) {
    await assertCompetenciesUsable(req.body.competencies);
  }

  const content = await inTransaction(async (session) => {
    const [created] = await Content.create(
      [{ ...req.body, createdBy: req.user._id, updatedBy: req.user._id }],
      {
        session,
      },
    );
    await recordAudit({
      actor: req.user,
      action: "content.created",
      target: { type: "Content", id: created._id },
      session,
    });
    return created;
  });

  res.status(201).json({ status: "success", content: await teamViewOne(content) });
}

export async function updateContent(req, res) {
  if (req.body.competencies) {
    await assertCompetenciesUsable(req.body.competencies);
  }

  const content = await inTransaction(async (session) => {
    const found = await Content.findById(req.params.id).session(session);

    if (!found) {
      throw new AppError(404, "Content not found");
    }

    if (!EDITABLE.includes(found.status)) {
      throw new AppError(409, "Only draft or rejected content can be updated");
    }

    found.set(req.body);
    found.updatedBy = req.user._id;
    await found.save({ session });

    // Only the names of the changed fields are logged, never their content
    await recordAudit({
      actor: req.user,
      action: "content.updated",
      target: { type: "Content", id: found._id },
      meta: { field: Object.keys(req.body).join(",").slice(0, 200) },
      session,
    });
    return found;
  });

  res.json({ status: "success", content: await teamViewOne(content) });
}

// Published content is never edited. A new draft version is made from it instead (FR-CMS-001).
export async function createContentVersion(req, res) {
  const content = await inTransaction(async (session) => {
    const source = await Content.findById(req.params.id).session(session);

    if (!source) {
      throw new AppError(404, "Content not found");
    }

    if (source.status !== "published") {
      throw new AppError(409, "Only published content can get a new version");
    }

    const rootId = source.rootId ?? source._id;
    const open = await Content.exists({
      ...lineageFilter(rootId),
      status: { $in: ["draft", "in_review", "approved", "rejected"] },
    }).session(session);

    if (open) {
      throw new AppError(409, "A newer version of this content is already in progress");
    }

    // The approval is not copied: review-required content must be approved again
    const [created] = await Content.create(
      [
        {
          title: source.title,
          type: source.type,
          description: source.description,
          ageBand: source.ageBand,
          language: source.language,
          domain: source.domain,
          level: source.level,
          estimatedMinutes: source.estimatedMinutes,
          competencies: source.competencies,
          reviewRequired: source.reviewRequired,
          status: "draft",
          version: source.version + 1,
          rootId,
          previousVersion: source._id,
          createdBy: req.user._id,
          updatedBy: req.user._id,
        },
      ],
      { session },
    );

    await recordAudit({
      actor: req.user,
      action: "content.version_created",
      target: { type: "Content", id: created._id },
      session,
    });
    return created;
  });

  res.status(201).json({ status: "success", content: await teamViewOne(content) });
}

export async function listContentVersions(req, res) {
  const content = await Content.findById(req.params.id);

  if (!content) {
    throw new AppError(404, "Content not found");
  }

  const rootId = content.rootId ?? content._id;
  const versions = await Content.find(lineageFilter(rootId)).sort({ version: 1 });

  res.json({
    status: "success",
    rootId,
    count: versions.length,
    versions: await teamView(versions),
  });
}

// The content, or a 404. Read inside the transaction, so two people cannot decide at the same moment.
async function findForChange(id, session) {
  const content = await Content.findById(id).session(session);
  if (!content) throw new AppError(404, "Content not found");
  return content;
}

// Sends a draft to review, or rejected content again after it was fixed
export async function submitForReview(req, res) {
  const content = await inTransaction(async (session) => {
    const found = await findForChange(req.params.id, session);

    if (!EDITABLE.includes(found.status)) {
      throw new AppError(409, "Only draft or rejected content can be submitted for review");
    }

    found.status = "in_review";
    found.reviewRequired = true;
    await found.save({ session });

    await recordAudit({
      actor: req.user,
      action: "content.submitted",
      target: { type: "Content", id: found._id },
      session,
    });
    return found;
  });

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

    found.assignedReviewer = reviewerId ?? undefined;
    // Not an edit of the content: "saved 2 minutes ago" must not change
    await found.save({ session, timestamps: false });

    await recordAudit({
      actor: req.user,
      action: "content.reviewer_changed",
      target: { type: "Content", id: found._id },
      session,
    });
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
    found.rejection = undefined;
    await found.save({ session });

    await recordAudit({
      actor: req.user,
      action: "content.approved",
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
      details: { notes: req.body.notes.length },
      session,
    });
    return found;
  });

  res.json({ status: "success", content: await teamViewOne(content) });
}

export async function publishContent(req, res) {
  const session = await mongoose.startSession();
  let content;

  try {
    await session.withTransaction(async () => {
      content = await Content.findById(req.params.id).session(session);

      if (!content) {
        throw new AppError(404, "Content not found");
      }

      if (content.status === "rejected") {
        throw new AppError(409, "Rejected content must be fixed and approved before publishing");
      }
      // "in_review" is here for content approved before the "approved" status existed. Without an
      // approval it is refused below.
      if (!["draft", "in_review", "approved"].includes(content.status)) {
        throw new AppError(409, "Only draft or approved content can be published");
      }

      if (content.competencies.length === 0) {
        throw new AppError(409, "Content needs at least one competency before publishing");
      }

      const needsReview = content.reviewRequired || alwaysNeedsReview(content);
      if (needsReview && (!content.reviewedBy || !content.approvedAt)) {
        throw new AppError(409, "Content must be approved by a reviewer before publishing");
      }

      // Only one version is live: older published versions of the same content are archived
      const older = await Content.find({
        ...lineageFilter(content.rootId ?? content._id),
        _id: { $ne: content._id },
        status: "published",
      }).session(session);

      for (const previous of older) {
        previous.status = "archived";
        await previous.save({ session });
        await recordAudit({
          actor: req.user,
          action: "content.archived",
          target: { type: "Content", id: previous._id },
          session,
        });
      }

      content.status = "published";
      await content.save({ session });

      await recordAudit({
        actor: req.user,
        action: "content.published",
        target: { type: "Content", id: content._id },
        session,
      });
      await tellAuthor({
        content,
        type: "content_published",
        actorId: req.user._id,
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  // After the transaction: what readers may see has changed
  publishedContentCache.clear();

  res.json({ status: "success", content: await teamViewOne(content) });
}
