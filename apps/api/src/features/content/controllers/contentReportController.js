// Reporting content that is wrong or not suitable (SEC-013), and the content team's list of reports.
import { findChildInFamily } from "../../../shared/security/findChildInFamily.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import { eligibleForChild } from "../../tasks/services/contentLinking.js";
import mongoose from "mongoose";
import Content from "../models/Content.js";
import Family from "../../accounts/models/Family.js";
import Notification from "../../accounts/models/Notification.js";
import User from "../../accounts/models/User.js";
import ContentReport, { CONTENT_SCOPE } from "../models/ContentReport.js";
import { tellAuthor } from "../services/contentNotices.js";
import { OPERATIONAL } from "../../admin/services/operationalReports.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { listReportsQuery } from "../validation/reportValidation.js";

import { moderate, reportPage } from "./reportModeration.js";
const PAGE_SIZE = 20;

// What a family or a teacher can have seen: a task may still point to a version archived since
const SEEN = ["published", "archived"];
const CAN_SEE_ALL = ["content_admin", "reviewer", "platform_admin"];

export const view = (report, content) => ({
  id: report._id,
  reporterRole: report.reporterRole,
  ...(report.type
    ? {
        reference: report.reference,
        type: report.type,
        problem: report.problem,
        subject: report.subject,
        description: report.description,
      }
    : {
        reference: report.reference ?? null,
        contentId: report.contentId,
        contentTitle: content?.title ?? null,
        contentStatus: content?.status ?? null,
        reason: report.reason,
        details: report.details,
      }),
  status: report.status === "open" && report.forwardedAt ? "in_review" : report.status,
  decidedAt: report.decidedAt,
  decisionNote: report.decisionNote,
  createdAt: report.createdAt,
});

/**
 * POST /reports, from a parent, and POST /teacher/reports, from a teacher: an issue without a piece
 * of content. A teacher's always goes to the Platform Admin.
 */
export async function submitReport(req, res) {
  const { type, problem, subject, description } = req.body;
  const reference = await ContentReport.nextReference();
  const report = await inTransaction(async (session) => {
    const [made] = await ContentReport.create(
      [
        {
          ...(req.user.role === "teacher"
            ? { senderId: req.user._id }
            : { familyId: req.family._id }),
          reporterRole: req.user.role,
          reference,
          type,
          problem: type === "other" ? problem : undefined,
          subject,
          description,
        },
      ],
      { session },
    );
    // The audit viewer can also review reports. Keep who sent it private.
    await recordAudit({
      actor: { role: req.user.role },
      action: "report.submitted",
      target: { type: "ContentReport", id: made._id },
      session,
    });
    return made;
  });
  res.status(201).json({ report: { id: report._id, reference, status: report.status } });
}

/** The inbox of who sent a general report: the teacher's, or the family's parent's. */
async function senderOf(report, session) {
  if (report.senderId) {
    const active = { _id: report.senderId, status: "active" };
    return (await User.exists(active).session(session)) && { userId: report.senderId };
  }
  if (!report.familyId) return null;
  const family = await Family.findById(report.familyId).select("parentId").session(session).lean();
  return family && { userId: family.parentId, familyId: family._id };
}

/** Tells the sender that their report was closed. False when there is nobody left to tell. */
export async function notifySender(report, session) {
  const sender = await senderOf(report, session);
  if (!sender) return false;
  const fixed = report.status === "fixed";
  await Notification.create(
    [
      {
        ...sender,
        type: "report_resolved",
        reminderKey: `report:${report._id}`,
        title: {
          en: fixed
            ? `Report ${report.reference} has been resolved.`
            : `Report ${report.reference} was reviewed and dismissed.`,
          ar: fixed
            ? `تم حل البلاغ ${report.reference}.`
            : `تمت مراجعة البلاغ ${report.reference} وحفظه دون إجراء.`,
        },
      },
    ],
    { session },
  );
  return true;
}

/** What a child reports from their planets: a story, or a Faith or Manners lesson. */
const childCanReport = (content) =>
  content.type === "story" ||
  (content.type === "lesson" && ["faith", "character"].includes(content.domain));

/** POST /content/:id/reports: a parent, a teacher or the content team reports one piece. */
export async function reportContent(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(404, "Content not found");
  const content = await Content.findById(String(req.params.id))
    .select("status title createdBy type domain ageBand ageBands hidden")
    .lean();
  if (!content || !(SEEN.includes(content.status) || CAN_SEE_ALL.includes(req.user.role))) {
    throw new AppError(404, "Content not found");
  }

  if (req.user.role === "child") {
    const child = await findChildInFamily(req, req.user.childId);
    if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id)))
      throw new AppError(403, "Active consent is required");
    // A story, or the video of a Faith or Manners lesson, under its ⋯ (Mohammad, 2026-12-26)
    if (!childCanReport(content) || !eligibleForChild(content, child))
      throw new AppError(404, "Content not found");
  }
  const { reason, details } = req.body;
  const reference = await ContentReport.nextReference();
  try {
    const report = await inTransaction(async (session) => {
      const [made] = await ContentReport.create(
        [
          {
            contentId: content._id,
            reference,
            reporterId: req.user._id,
            reporterRole: req.user.role,
            reason,
            details,
          },
        ],
        { session },
      );
      await recordAudit({
        actor: req.user.role === "child" ? { role: "child" } : req.user,
        action: "content.reported",
        target: { type: "Content", id: content._id },
        session,
      });
      await tellAuthor({
        content,
        type: "content_reported",
        actorId: req.user._id,
        // Only the role, for "A parent reported a content issue": never who or what they wrote
        details: { reporterRole: req.user.role },
        session,
      });
      return made;
    });
    res.status(201).json({
      status: "success",
      report: { id: report._id, reason: report.reason, status: report.status },
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(409, "You already reported this. The team is looking at it");
    }
    throw error;
  }
}

/**
 * GET /content/reports: the newest first, open ones by default. It says the role of the person who
 * reported, never who: the team needs the problem, not the family.
 */
export async function listReports(req, res) {
  if (req.query.scope !== undefined) return reportPage(req, res, view);
  const query = listReportsQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const { status, contentId, before } = query.data;

  const filter = {
    ...(req.user.role === "platform_admin" ? {} : CONTENT_SCOPE),
    status: { $eq: status },
  };
  if (contentId) filter.contentId = { $eq: String(contentId) };
  if (before) filter._id = { $lt: new mongoose.Types.ObjectId(String(before)) };

  const found = await ContentReport.find(filter)
    .select("-reporterId -decidedBy")
    .sort({ _id: -1 })
    .limit(PAGE_SIZE + 1)
    .lean();
  const page = found.slice(0, PAGE_SIZE);
  const contents = await Content.find({
    _id: { $in: page.map((report) => report.contentId).filter(Boolean) },
  })
    .select("title status")
    .lean();
  const byId = new Map(contents.map((content) => [String(content._id), content]));

  res.status(200).json({
    status: "success",
    reports: page.map((report) => view(report, byId.get(String(report.contentId)))),
    next: found.length > PAGE_SIZE ? page.at(-1)._id : null,
  });
}

/** PATCH /content/reports/:reportId: closes an open report, once. Audited in the same transaction. */
export async function decideReport(req, res) {
  const { reportId } = req.params;
  if (!mongoose.isValidObjectId(reportId)) throw new AppError(404, "Report not found");
  const id = { $eq: String(reportId) };
  if (req.body.action) return moderate(req, res);
  const scope = req.user.role === "platform_admin" ? {} : CONTENT_SCOPE;
  const { status, note } = req.body;
  // A report about the app is the Platform Admin's, whose Reports page asks for a note. This route
  // cannot be a way around it. What a report is about never changes, so it can be read first.
  const appReport = { $and: [scope, OPERATIONAL], _id: id, status: "open" };
  if (!note && (await ContentReport.exists(appReport)))
    throw new AppError(400, "Add a resolution note", "note_required");

  const report = await inTransaction(async (session) => {
    const decided = await ContentReport.findOneAndUpdate(
      { ...scope, _id: id, status: "open" },
      {
        $set: { status, decisionNote: note, decidedBy: req.user._id, decidedAt: new Date() },
      },
      { returnDocument: "after", runValidators: true, session },
    ).select("+familyId +senderId");
    if (!decided) return null;
    if (decided.type) await notifySender(decided, session);
    await recordAudit({
      actor: req.user,
      action: decided.type ? "report.decided" : "content.report_decided",
      target: decided.type
        ? { type: "ContentReport", id: decided._id }
        : { type: "Content", id: decided.contentId },
      meta: { reason: status },
      session,
    });
    return decided;
  });

  if (!report) {
    if (await ContentReport.exists({ ...scope, _id: id }))
      throw new AppError(409, "Already decided");
    throw new AppError(404, "Report not found");
  }
  const content = report.contentId
    ? await Content.findById(report.contentId).select("title status").lean()
    : null;
  res.status(200).json({ status: "success", report: view(report, content) });
}
