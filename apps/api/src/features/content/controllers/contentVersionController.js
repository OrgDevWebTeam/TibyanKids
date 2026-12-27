import mongoose from "mongoose";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import Content from "../models/Content.js";
import User from "../../accounts/models/User.js";
import { CONTENT_HISTORY_ACTIONS, historyView } from "../services/contentHistory.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { contentHistoryQuery } from "../validation/contentListValidation.js";
import {
  inTransaction,
  lineageFilter,
  teamView,
  teamViewOne,
  withdrawn,
} from "../services/contentHelpers.js";

// Published content is never edited. A new draft version is made from it instead (FR-CMS-001).
export async function createContentVersion(req, res) {
  const content = await inTransaction(async (session) => {
    const source = await Content.findById(req.params.id).session(session);

    if (!source) {
      throw new AppError(404, "Content not found");
    }

    const rootId = source.rootId ?? source._id;
    const correction = source.status === "archived" && (await withdrawn(source._id, session));
    if (source.status !== "published" && !correction) {
      throw new AppError(409, "Only published or withdrawn content can get a new version");
    }
    if (
      correction &&
      (await Content.exists({
        ...lineageFilter(rootId),
        version: { $gt: source.version },
        $and: [{ $or: [{ status: "published" }, { publishedAt: { $ne: null } }] }],
      }).session(session))
    ) {
      throw new AppError(409, "Use the most recent published version");
    }
    const open = await Content.exists({
      ...lineageFilter(rootId),
      status: { $in: ["draft", "in_review", "approved", "rejected"] },
    }).session(session);

    if (open) {
      throw new AppError(409, "A newer version of this content is already in progress");
    }

    // Discarded drafts can already occupy the next version number.
    const latest = await Content.findOne(lineageFilter(rootId))
      .sort({ version: -1 })
      .select("version")
      .session(session);
    // The approval is not copied: review-required content must be approved again
    const [created] = await Content.create(
      [
        {
          title: source.title,
          code: source.code,
          type: source.type,
          description: source.description,
          material: source.material,
          ageBand: source.ageBand,
          ageBands: source.ageBands,
          language: source.language,
          domain: source.domain,
          level: source.level,
          levels: source.levels,
          estimatedMinutes: source.estimatedMinutes,
          competencies: source.competencies,
          pillars: source.pillars,
          outcomes: source.outcomes,
          challenge: source.challenge,
          taskText: source.taskText,
          taskDate: source.taskDate,
          daily: source.daily,
          taskDates: source.taskDates,
          starter: source.starter,
          link: source.link,
          arabic: source.arabic,
          faith: source.faith,
          manners: source.manners,
          // A story's was dropped (its outcomes speak to the parents instead)
          mission: source.type === "story" ? undefined : source.mission,
          video: source.video,
          reviewRequired: Boolean(correction) || source.reviewRequired,
          status: "draft",
          version: latest.version + 1,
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

const HISTORY_PAGE_SIZE = 50;

/**
 * GET /content/:id/history: what the team did to this content, in all its versions, the newest first.
 * `before` (an event id) gives the next page. What families reported is not here: the team never
 * sees who reported.
 */
export async function listContentHistory(req, res) {
  const query = contentHistoryQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const content = await Content.findById(req.params.id);
  if (!content) throw new AppError(404, "Content not found");

  const versions = await Content.find(lineageFilter(content.rootId ?? content._id))
    .select("version")
    .lean();
  const filter = {
    targetType: "Content",
    targetId: { $in: versions.map((version) => version._id) },
    action: { $in: CONTENT_HISTORY_ACTIONS },
    result: "success",
  };
  const { before } = query.data;
  if (before) filter._id = { $lt: new mongoose.Types.ObjectId(String(before)) };

  const found = await AuditEvent.find(filter)
    .sort({ _id: -1 })
    .limit(HISTORY_PAGE_SIZE + 1)
    .lean();
  const page = found.slice(0, HISTORY_PAGE_SIZE);
  const actors = await User.find({ _id: { $in: page.map((event) => event.actorId) } })
    .select("name")
    .lean();

  res.json({
    status: "success",
    events: historyView({ events: page, versions, actors }),
    next: found.length > HISTORY_PAGE_SIZE ? page.at(-1)._id : null,
  });
}
