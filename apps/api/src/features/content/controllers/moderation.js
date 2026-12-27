import { bandsOf, forAge, levelsOf } from "../../tasks/services/contentLinking.js";
import { z } from "zod";
import { date, today } from "./reviewOperations.js";
import { AGE_BANDS } from "../../../shared/constants.js";
import { REVIEW_NOTE_MAX_LENGTH } from "../services/reviewRules.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { recordAudit } from "../../../shared/security/audit.js";
import AppError from "../../../shared/AppError.js";
import Content from "../models/Content.js";
import User from "../../accounts/models/User.js";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import { tellAuthor, tellReviewer } from "../services/contentNotices.js";
import { invalidInput } from "../../../shared/middleware/validate.js";

const note = z.string().trim().min(1).max(REVIEW_NOTE_MAX_LENGTH);
export const approval = z.strictObject({
  // Without a day, the reviewer publishes it themselves from Publish (Mohammad, 2026-12-26)
  publishDate: date.refine((value) => value >= today()).optional(),
  note: note.optional(),
});
export const commentSchema = z.strictObject({ note });
export const emptySchema = z.preprocess((v) => v ?? {}, z.strictObject({}));
export const pageQuery = {
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().positive().max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
const queue = z.strictObject({
  ...pageQuery,
  queue: z.literal("true"),
  ageBand: z.enum(AGE_BANDS).optional(),
  sort: z.enum(["oldest", "newest"]).default("oldest"),
});
/** What waits for a review, filtered and by page. */
export async function reviewQueue(req, res) {
  const parsed = queue.safeParse(req.query);
  if (!parsed.success) return invalidInput(res, parsed.error.issues);
  const { ageBand, sort, page, limit, q } = parsed.data;
  const rows = await Content.find({ status: "in_review", ...(ageBand && forAge(ageBand)) })
    .select("code title ageBand ageBands type domain level levels assignedReviewer")
    .lean();
  const events = await AuditEvent.aggregate([
    {
      $match: {
        targetType: "Content",
        targetId: { $in: rows.map((r) => r._id) },
        action: "content.submitted",
        result: "success",
      },
    },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $group: {
        _id: "$targetId",
        submittedAt: { $first: "$createdAt" },
        actor: { $first: "$actorId" },
      },
    },
  ]);
  const dates = new Map(events.map((e) => [String(e._id), e]));
  const users = await User.find({
    _id: {
      $in: [...events.map((e) => e.actor), ...rows.map((r) => r.assignedReviewer)].filter(Boolean),
    },
  })
    .select("name status")
    .lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const matches = rows
    .map((r) => {
      const event = dates.get(String(r._id));
      const reviewer = byId.get(String(r.assignedReviewer));
      return {
        id: r._id,
        code: r.code ?? null,
        title: r.title,
        domain: r.domain ?? null,
        level: r.level ?? null,
        levels: levelsOf(r),
        ageBand: r.ageBand,
        ageBands: bandsOf(r),
        type: r.type,
        submittedAt: event?.submittedAt ?? null,
        submitter: byId.get(String(event?.actor))?.name ?? null,
        assigned: reviewer?.name ?? null,
        unavailable: !!r.assignedReviewer && reviewer?.status !== "active",
      };
    })
    .filter(
      (r) =>
        !q ||
        [r.title, String(r.id), r.code ?? "", r.submitter ?? ""].some((value) =>
          value.toLowerCase().includes(q.toLowerCase()),
        ),
    );
  matches.sort(
    (a, b) =>
      Number(!a.submittedAt) - Number(!b.submittedAt) ||
      (sort === "oldest" ? 1 : -1) * (a.submittedAt - b.submittedAt) ||
      String(a.id).localeCompare(String(b.id)),
  );
  res.set("Cache-Control", "no-store").json({
    items: matches.slice((page - 1) * limit, page * limit),
    page,
    total: matches.length,
    pages: Math.ceil(matches.length / limit),
    ageBands: AGE_BANDS,
  });
}
/** Adds a reviewer's comment. */
export async function comment(req, res) {
  await inTransaction(async (session) => {
    const item = await Content.findOneAndUpdate(
      { _id: req.params.id, status: "in_review" },
      { $push: { reviewComments: { body: req.body.note, by: req.user._id, at: new Date() } } },
      { session, timestamps: false },
    );
    if (!item) throw new AppError(409, "Content must be in review");
    await recordAudit({
      actor: req.user,
      action: "content.updated",
      target: { type: "Content", id: item._id },
      meta: { field: "reviewComments" },
      session,
    });
    await tellAuthor({
      actorId: req.user._id,
      content: item,
      type: "content_review_comment",
      session,
    });
  });
  res.json({ status: "success" });
}
/** Takes an approval back. */
export async function undo(req, res) {
  await inTransaction(async (session) => {
    const item = await Content.findOne({ _id: req.params.id, status: "approved" }).session(session);
    if (!item) throw new AppError(409, "Content must be approved and unpublished");
    if (!item.reviewedBy?.equals(req.user._id) && req.user.role !== "platform_admin")
      throw new AppError(403, "Only the approver or platform administrator can undo approval");
    item.status = "in_review";
    item.reviewRequired = true;
    item.approvedAt = item.reviewedBy = item.publishDate = undefined;
    await item.save({ session });
    await recordAudit({
      actor: req.user,
      action: "content.updated",
      meta: { field: "status,reviewedBy,approvedAt,publishDate", reason: "approval_undone" },
      target: { type: "Content", id: item._id },
      session,
    });
    await tellAuthor({
      content: item,
      type: "content_approval_undone",
      actorId: req.user._id,
      session,
    });
    await tellReviewer({ content: item, actorId: req.user._id, session });
  });
  res.json({ status: "success" });
}
