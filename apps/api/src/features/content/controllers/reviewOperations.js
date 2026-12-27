import { settings } from "../../../shared/settings/platformSettings.js";
import { z } from "zod";
import Content from "../models/Content.js";
import { bandsOf, levelsOf } from "../../tasks/services/contentLinking.js";
import { lineageFilter } from "../services/contentHelpers.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { publishedContentCache } from "../../../shared/database/readCaches.js";
import { byHand, publicationBlock, mappingsFor } from "../services/publication.js";
import { dayOf, startOfDay, addDays } from "../../../shared/days.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";

export const date = z.iso.date().refine((v) => Number(v.slice(0, 4)) >= 100 && v < "9999-12-31");

/** Today, in the platform's time zone. */
export const today = () => dayOf(new Date(), settings.timeZone);

/** Sets the day approved content goes live. */
export async function schedule(req, res) {
  const input = z.object({ publishDate: date }).strict().safeParse(req.body);
  if (!input.success || input.data.publishDate < today())
    throw new AppError(400, "Choose today or later");
  const { publishDate } = input.data;
  await Content.db.transaction(async (session) => {
    const item = await Content.findOneAndUpdate(
      { _id: req.params.id, status: "approved" },
      { $set: { publishDate } },
      { session },
    );
    if (!item) throw new AppError(409, "Only approved content can be scheduled");
    await recordAudit({
      actor: req.user,
      action: "content.updated",
      target: { type: "Content", id: item._id },
      meta: { field: "publishDate", reason: publishDate },
      session,
    });
  });
  res.json({ publishDate, timeZone: settings.timeZone });
}

// What contentProblems reads to say why content cannot go out: without these, a story's video or a
// task's text looked missing and complete content showed "Check competency mappings".
const PUBLISH_CHECK =
  "taskText arabic.title arabic.taskText taskDate taskDates starter faith manners mission video.status material.format outcomes";

/** What is approved, live or rejected, for the Publish page. */
export async function publicationQueue(req, res) {
  const rows = await Content.find({ status: { $in: ["approved", "published", "rejected"] } })
    .select(
      "code title description type domain level levels ageBand ageBands status competencies approvedAt createdBy reviewedBy reviewRequired pillars publishDate publishedAt publishedBy version hidden rejection updatedAt " +
        PUBLISH_CHECK,
    )
    .sort({ updatedAt: -1, _id: -1 })
    .populate("publishedBy", "name")
    .populate("createdBy", "name")
    .populate("rejection.by", "name")
    .lean();
  const map = await mappingsFor(rows);
  const day = today();
  res.set("Cache-Control", "no-store").json({
    today: day,
    refreshAfterMs: Math.max(
      0,
      startOfDay(addDays(day, 1), settings.timeZone).getTime() - Date.now(),
    ),
    timeZone: settings.timeZone,
    items: rows.map((item) => {
      const {
        _id,
        title,
        description,
        type,
        domain,
        ageBand,
        level,
        publishDate,
        publishedAt,
        publishedBy,
        version,
      } = item;
      const live = item.status === "published";
      const declined = item.status === "rejected";
      // Why approved content cannot go out yet: shown with it, it is still ready. Its day does not
      // stop the reviewer, who may publish it before then or without one.
      const block = live || declined ? null : byHand(publicationBlock(item, map));
      return {
        id: _id,
        code: item.code ?? null,
        ageBands: bandsOf(item),
        levels: levelsOf(item),
        author: item.createdBy?.name ?? null,
        active: !item.hidden,
        reasons: declined ? (item.rejection?.notes ?? []) : [],
        declinedBy: declined ? (item.rejection?.by?.name ?? null) : null,
        declinedAt: declined ? (item.rejection?.at ?? null) : null,
        title,
        description,
        type,
        domain,
        ageBand,
        level,
        version,
        publishDate,
        publishedAt,
        publisher: publishedBy?.name,
        block,
        state: live ? "published" : declined ? "declined" : "ready",
        codes: item.competencies.map((id) => map.get(String(id))?.code).filter(Boolean),
      };
    }),
  });
}

/** PATCH /content/:id/visibility: Taxonomy's switch. Deactivated content stays published, hidden from children. */
export async function setVisibility(req, res) {
  const input = z.strictObject({ active: z.boolean() }).safeParse(req.body);
  if (!input.success) return invalidInput(res, input.error.issues);
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw new AppError(404, "Content not found");
  const { active } = input.data;
  await inTransaction(async (session) => {
    const item = await Content.findOne({ _id: { $eq: req.params.id }, status: "published" })
      .select("rootId")
      .session(session);
    if (!item) throw new AppError(404, "Only published content can be activated or deactivated");
    await Content.updateMany(
      lineageFilter(item.rootId ?? item._id),
      { $set: { hidden: !active } },
      { session, timestamps: false },
    );
    await recordAudit({
      actor: req.user,
      action: "content.updated",
      target: { type: "Content", id: item._id },
      meta: { field: "hidden", reason: active ? "activated" : "deactivated" },
      session,
    });
  });
  publishedContentCache.clear();
  res.json({ status: "success", active });
}
