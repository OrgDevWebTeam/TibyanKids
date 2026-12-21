import { settings } from "../config/platformSettings.js";
import { z } from "zod";
import ContentReport, { CONTENT_SCOPE } from "../Models/ContentReport.js";
import Content from "../Models/Content.js";
import User from "../Models/User.js";
import Notification from "../Models/Notification.js";
import AppError from "../utils/AppError.js";
import { recordAudit } from "../utils/audit.js";
import { inTransaction } from "../utils/inTransaction.js";
import { publishedContentCache } from "../utils/readCaches.js";
import { archiveVersion } from "./contentController.js";
import { invalidInput } from "../middlewares/validate.js";
import { objectId } from "../validations/helpers.js";
import { pageQuery } from "./moderation.js";
import { date } from "./reviewOperations.js";
import { startOfDay, addDays } from "../summaries/days.js";

const query = z
  .strictObject({
    ...pageQuery,
    scope: z.literal("content"),
    status: z.enum(["open", "in_review", "dismissed", "fixed"]).optional(),
    reporterRole: z
      .enum(["parent", "child", "teacher", "reviewer", "content_admin", "platform_admin"])
      .optional(),
    from: date.optional(),
    to: date.optional(),
    sort: z.enum(["newest", "oldest"]).default("newest"),
    contentId: objectId("Content").optional(),
    reportId: objectId("Report").optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to);
export async function reportPage(req, res, view) {
  const parsed = query.safeParse(req.query);
  if (!parsed.success) return invalidInput(res, parsed.error.issues);
  const { page, limit, status, q, from, to, sort, reporterRole, contentId, reportId } = parsed.data;
  const filter = { ...CONTENT_SCOPE };
  if (status) filter.status = status === "in_review" ? "open" : status;
  if (status === "in_review" || status === "open")
    filter.forwardedAt = { $exists: status === "in_review" };
  if (contentId) filter.contentId = contentId;
  if (reportId) filter._id = reportId;
  if (reporterRole) filter.reporterRole = reporterRole;
  if (from || to)
    filter.createdAt = {
      ...(from && { $gte: startOfDay(from, settings.timeZone) }),
      ...(to && { $lt: startOfDay(addDays(to, 1), settings.timeZone) }),
    };
  if (q) {
    const needle = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const ids = await Content.distinct("_id", { title: needle });
    filter.$and = [
      {
        $or: [
          { contentId: { $in: ids } },
          { subject: needle },
          { reference: needle },
          ...(/^[a-f0-9]{24}$/i.test(q) ? [{ _id: q }] : []),
        ],
      },
    ];
  }
  const direction = sort === "newest" ? -1 : 1;
  const [rows, total] = await Promise.all([
    ContentReport.find(filter)
      .select("-decidedBy")
      .sort({ createdAt: direction, _id: direction })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ContentReport.countDocuments(filter),
  ]);
  const linked = await Content.find({ _id: { $in: rows.map((r) => r.contentId).filter(Boolean) } })
    .select("title status assignedReviewer")
    .populate("assignedReviewer", "name")
    .lean();
  const byId = new Map(linked.map((c) => [String(c._id), c]));
  // The account that reported, for the Review admin: a child reports with their parent's account
  const people = await User.find({ _id: { $in: rows.map((r) => r.reporterId).filter(Boolean) } })
    .select("name")
    .lean();
  const names = new Map(people.map((u) => [String(u._id), u.name ?? null]));
  const items = rows.map((r) => {
    const c = byId.get(String(r.contentId));
    return {
      ...view(r, c),
      reporter: r.reporterId
        ? { id: r.reporterId, name: names.get(String(r.reporterId)) ?? null }
        : null,
      assigned: c?.assignedReviewer?.name ?? null,
      forwardedAt: r.forwardedAt,
      unpublishedAt: r.unpublishedAt,
    };
  });
  res
    .set("Cache-Control", "no-store")
    .json({ items, total, page, pages: Math.ceil(total / limit), timeZone: settings.timeZone });
}
export async function moderate(req, res) {
  if (!["reviewer", "platform_admin"].includes(req.user.role))
    throw new AppError(403, "Reviewer required");
  const { action } = req.body;
  const unpublish = action === "unpublish";
  await inTransaction(async (session) => {
    const report = await ContentReport.findOne({
      _id: req.params.reportId,
      ...CONTENT_SCOPE,
    }).session(session);
    if (!report) throw new AppError(404, "Report not found");
    if (report.status !== "open" || report.forwardedAt)
      throw new AppError(409, "Report is no longer new");
    const content = report.contentId
      ? await Content.findById(report.contentId).session(session)
      : null;
    if (unpublish) {
      if (!content || content.status !== "published" || report.unpublishedAt)
        throw new AppError(409, "Only published content can be withdrawn");
      await archiveVersion(content, req.user, session);
      report.unpublishedAt = new Date();
    } else {
      const recipients = await User.find({ role: "content_admin", status: "active" })
        .select("_id")
        .session(session)
        .lean();
      const author = recipients.find((u) => u._id.equals(content?.createdBy));
      if (!recipients.length) throw new AppError(409, "No active content administrator");
      const title = content?.title?.slice(0, 100) ?? report.reference ?? String(report._id);
      // The Content Admin gets the title and the description of the report
      const description = (report.details || report.description || "").slice(0, 300);
      await Notification.insertMany(
        (author ? [author] : recipients).map((u) => ({
          userId: u._id,
          type: "content_reported",
          contentId: report.contentId,
          title: {
            en: "Report forwarded for review: " + title,
            ar: "بلاغ محوّل للمراجعة: " + title,
          },
          ...(description ? { details: { en: description, ar: description } } : {}),
        })),
        { session },
      );
      report.forwardedAt = new Date();
    }
    await report.save({ session });
    await recordAudit({
      actor: req.user,
      action: report.type ? "report.decided" : "content.report_decided",
      target: report.type
        ? { type: "ContentReport", id: report._id }
        : { type: "Content", id: report.contentId },
      meta: { reason: action, requestId: String(report._id) },
      session,
    });
  });
  if (unpublish) publishedContentCache.clear();
  res.json({ status: "success" });
}
