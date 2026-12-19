import AuditEvent from "../Models/AuditEvent.js";
import Content from "../Models/Content.js";

import ContentReport, { CONTENT_SCOPE } from "../Models/ContentReport.js";
import { settings } from "../config/platformSettings.js";
import { publicationBlock, mappingsFor } from "../content/publication.js";
import { dayOf, addDays, startOfDay } from "../summaries/days.js";

const recent = 5;
const summary = (rows) => ({ total: rows.length, items: rows.slice(0, recent) });
const contentRow = (item, at) => ({ id: item._id, title: item.title, at });

async function inReview(period) {
  // A resubmission counts once. Editing a draft or reassigning a reviewer is not a submission.
  const events = await AuditEvent.find({
    action: "content.submitted",
    targetType: "Content",
    result: "success",
    createdAt: period,
  })
    .select("targetId createdAt")
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  const times = new Map();
  for (const event of events)
    if (event.targetId && !times.has(String(event.targetId)))
      times.set(String(event.targetId), event.createdAt);
  const open = await Content.find({ _id: { $in: [...times.keys()] }, status: "in_review" })
    .select("title")
    .lean();
  const byId = new Map(open.map((item) => [String(item._id), item]));
  const rows = [];
  for (const [id, at] of times) if (byId.has(id)) rows.push(contentRow(byId.get(id), at));
  return summary(rows);
}

async function ready(date) {
  const items = await Content.find({ status: "approved", publishDate: date })
    .sort({ approvedAt: -1, _id: -1 })
    .lean();
  const map = await mappingsFor(items);
  return summary(
    items.filter((i) => !publicationBlock(i, map)).map((i) => contentRow(i, i.approvedAt)),
  );
}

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

export async function reviewDashboard(req, res) {
  const timeZone = settings.timeZone;
  const date = dayOf(new Date(), timeZone);
  const period = { $gte: startOfDay(date, timeZone), $lt: startOfDay(addDays(date, 1), timeZone) };
  const [review, publish, reported, pending, unresolved] = await Promise.all([
    inReview(period),
    ready(date),
    reports(period),
    Content.countDocuments({ status: "in_review" }),
    ContentReport.countDocuments({ ...CONTENT_SCOPE, status: "open" }),
  ]);
  res.set("Cache-Control", "no-store").json({
    date,
    timeZone,
    badges: { review: pending, reported: unresolved },
    refreshAfterMs: Math.max(0, period.$lt.getTime() - Date.now()),
    review,
    publish,
    reported,
  });
}
