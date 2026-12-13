// Reporting content that is wrong or not suitable (SEC-013), and the content team's list of reports.
import mongoose from "mongoose";
import Content from "../Models/Content.js";
import ContentReport from "../Models/ContentReport.js";
import { tellAuthor } from "../content/contentNotices.js";
import AppError from "../utils/AppError.js";
import { recordAudit } from "../utils/audit.js";
import { inTransaction } from "../utils/inTransaction.js";
import { invalidInput } from "../middlewares/validate.js";
import { listReportsQuery } from "../validations/reportValidation.js";

const PAGE_SIZE = 20;

// What a family or a teacher can have seen: a task may still point to a version archived since
const SEEN = ["published", "archived"];
const CAN_SEE_ALL = ["content_admin", "reviewer", "platform_admin"];

const view = (report, content) => ({
  id: report._id,
  contentId: report.contentId,
  contentTitle: content?.title ?? null,
  contentStatus: content?.status ?? null,
  reporterRole: report.reporterRole,
  reason: report.reason,
  details: report.details,
  status: report.status,
  decidedAt: report.decidedAt,
  decisionNote: report.decisionNote,
  createdAt: report.createdAt,
});

/** POST /content/:id/reports: a parent, a teacher or the content team reports one piece. */
export async function reportContent(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(404, "Content not found");
  const content = await Content.findById(String(req.params.id))
    .select("status title createdBy")
    .lean();
  if (!content || !(SEEN.includes(content.status) || CAN_SEE_ALL.includes(req.user.role))) {
    throw new AppError(404, "Content not found");
  }

  const { reason, details } = req.body;
  try {
    const report = await inTransaction(async (session) => {
      const [made] = await ContentReport.create(
        [
          {
            contentId: content._id,
            reporterId: req.user._id,
            reporterRole: req.user.role,
            reason,
            details,
          },
        ],
        { session },
      );
      await recordAudit({
        actor: req.user,
        action: "content.reported",
        target: { type: "Content", id: content._id },
        session,
      });
      await tellAuthor({
        content,
        type: "content_reported",
        actorId: req.user._id,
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
  const query = listReportsQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const { status, contentId, before } = query.data;

  const filter = { status: { $eq: status } };
  if (contentId) filter.contentId = { $eq: String(contentId) };
  if (before) filter._id = { $lt: new mongoose.Types.ObjectId(String(before)) };

  const found = await ContentReport.find(filter)
    .sort({ _id: -1 })
    .limit(PAGE_SIZE + 1)
    .lean();
  const page = found.slice(0, PAGE_SIZE);
  const contents = await Content.find({ _id: { $in: page.map((report) => report.contentId) } })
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
  const { status, note } = req.body;

  const report = await inTransaction(async (session) => {
    const decided = await ContentReport.findOneAndUpdate(
      { _id: id, status: "open" },
      {
        $set: { status, decisionNote: note, decidedBy: req.user._id, decidedAt: new Date() },
      },
      { returnDocument: "after", runValidators: true, session },
    );
    if (!decided) return null;
    await recordAudit({
      actor: req.user,
      action: "content.report_decided",
      target: { type: "Content", id: decided.contentId },
      meta: { reason: status },
      session,
    });
    return decided;
  });

  if (!report) {
    if (await ContentReport.exists({ _id: id })) throw new AppError(409, "Already decided");
    throw new AppError(404, "Report not found");
  }
  const content = await Content.findById(report.contentId).select("title status").lean();
  res.status(200).json({ status: "success", report: view(report, content) });
}
