import AuditEvent from "../../../shared/models/AuditEvent.js";
import Content from "../models/Content.js";
import User from "../../accounts/models/User.js";

import ContentReport, { CONTENT_SCOPE } from "../models/ContentReport.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { byHand, publicationBlock, mappingsFor } from "../services/publication.js";
import { dayOf, addDays, startOfDay } from "../../../shared/days.js";
import { invalidInput } from "../../../shared/middleware/validate.js";

/** Today, or the last 7 days with today (Mohammad, 2026-12-26: the dashboard filters by both). */
export const RANGES = ["today", "week"];

const recent = 5;
/** How many there are, and the latest. */
const summary = (rows) => ({ total: rows.length, items: rows.slice(0, recent) });
/** One piece of content in a short list. */
const contentRow = (item, at) => ({ id: item._id, title: item.title, at });

/** What was sent to review in the period. */
async function inReview(period) {
  // A resubmission counts once. Editing a draft or reassigning a reviewer is not a submission.
  const events = await AuditEvent.find({
    action: "content.submitted",
    targetType: "Content",
    result: "success",
    createdAt: period,
  })
    .select("targetId createdAt actorId")
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  const times = new Map();
  for (const event of events)
    if (event.targetId && !times.has(String(event.targetId)))
      times.set(String(event.targetId), event);
  const open = await Content.find({ _id: { $in: [...times.keys()] }, status: "in_review" })
    .select("title type")
    .lean();
  const byId = new Map(open.map((item) => [String(item._id), item]));
  const senders = await User.find({ _id: { $in: events.map((e) => e.actorId).filter(Boolean) } })
    .select("name")
    .lean();
  const nameOf = new Map(senders.map((u) => [String(u._id), u.name ?? null]));
  const rows = [];
  for (const [id, event] of times)
    if (byId.has(id))
      rows.push({
        ...contentRow(byId.get(id), event.createdAt),
        type: byId.get(id).type,
        by: nameOf.get(String(event.actorId)) ?? null,
      });
  return summary(rows);
}

/** Approved content planned for these days, or with no day: the reviewer publishes it by hand. */
async function ready(days) {
  const items = await Content.find({
    status: "approved",
    $or: [{ publishDate: days }, { publishDate: null }],
  })
    .sort({ approvedAt: -1, _id: -1 })
    .lean();
  const map = await mappingsFor(items);
  return summary(
    items
      .filter((i) => !byHand(publicationBlock(i, map)))
      .map((i) => ({ ...contentRow(i, i.approvedAt), publishDate: i.publishDate ?? null })),
  );
}

/** The reports of the period. */
async function reports(period) {
  const filter = { ...CONTENT_SCOPE, createdAt: period };
  const [total, latest] = await Promise.all([
    ContentReport.countDocuments(filter),
    ContentReport.find(filter)
      .select("reference contentId createdAt")
      .sort({ createdAt: -1, _id: -1 })
      .limit(recent)
      .lean(),
  ]);
  const contents = await Content.find({
    _id: { $in: latest.map((r) => r.contentId).filter(Boolean) },
  })
    .select("title")
    .lean();
  const titles = new Map(contents.map((c) => [String(c._id), c.title]));
  // Free text can identify the reporter. Keep it out of the dashboard.
  return {
    total,
    items: latest.map((r) => ({
      id: r._id,
      title: r.reference ?? titles.get(String(r.contentId)) ?? null,
      at: r.createdAt,
    })),
  };
}

/** Each content admin's content: waiting for review, ready to publish, declined and live. */
async function team() {
  const [admins, counts] = await Promise.all([
    User.find({ role: "content_admin", status: "active" }).select("name").sort({ name: 1 }).lean(),
    Content.aggregate([
      { $match: { status: { $in: ["in_review", "approved", "rejected", "published"] } } },
      { $group: { _id: { by: "$createdBy", status: "$status" }, count: { $sum: 1 } } },
    ]),
  ]);
  const of = (id, status) =>
    counts.find((c) => String(c._id.by) === String(id) && c._id.status === status)?.count ?? 0;
  return admins.map((admin) => ({
    id: admin._id,
    name: admin.name ?? null,
    inReview: of(admin._id, "in_review"),
    ready: of(admin._id, "approved"),
    declined: of(admin._id, "rejected"),
    published: of(admin._id, "published"),
  }));
}

/** Everything on the reviewer's dashboard. */
export async function reviewDashboard(req, res) {
  const range = req.query.range ?? "today";
  if (typeof range !== "string" || !RANGES.includes(range))
    return invalidInput(res, [{ path: ["range"], message: "Range must be today or week" }]);
  const timeZone = settings.timeZone;
  const date = dayOf(new Date(), timeZone);
  const from = range === "week" ? addDays(date, -6) : date;
  const period = { $gte: startOfDay(from, timeZone), $lt: startOfDay(addDays(date, 1), timeZone) };
  const [review, publish, reported, pending, unresolved, admins] = await Promise.all([
    inReview(period),
    ready(range === "week" ? { $gte: from, $lte: date } : date),
    reports(period),
    Content.countDocuments({ status: "in_review" }),
    ContentReport.countDocuments({ ...CONTENT_SCOPE, status: "open" }),
    team(),
  ]);
  res.set("Cache-Control", "no-store").json({
    date,
    from,
    range,
    timeZone,
    badges: { review: pending, reported: unresolved },
    refreshAfterMs: Math.max(0, period.$lt.getTime() - Date.now()),
    review,
    publish,
    reported,
    team: admins,
  });
}
