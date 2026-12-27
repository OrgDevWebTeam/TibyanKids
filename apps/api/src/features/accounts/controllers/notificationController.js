// The user's inbox (BE-11) and a child's daily summaries (FR-PAR-004)
import mongoose from "mongoose";
import Content from "../../content/models/Content.js";
import DailySummary from "../../progress/models/DailySummary.js";
import Notification from "../models/Notification.js";
import AppError from "../../../shared/AppError.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { addDays, dayOf } from "../../../shared/days.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { summaryRangeSchema } from "../../progress/validation/summaryValidation.js";

const PAGE_SIZE = 20;
const MAX_SUMMARY_DAYS = 31;

/** A notification as the app shows it. */
const view = (n, notes = new Map()) => ({
  id: n._id,
  type: n.type,
  title: n.title,
  details: n.details?.en ? n.details : undefined,
  childId: n.childId,
  summaryId: n.summaryId,
  weeklyInsightId: n.weeklyInsightId,
  sessionId: n.sessionId,
  bookingId: n.bookingId,
  groupSessionId: n.groupSessionId,
  teacherId: n.teacherId,
  contentId: n.contentId,
  noteId: n.noteId,
  subject: n.subject,
  // The reviewer's first note, for the author of rejected content ("The question gives the answer
  // away. Edit it, then resend it to review."). Read from the content, never kept in the inbox.
  note: n.type === "content_rejected" ? (notes.get(String(n.contentId)) ?? undefined) : undefined,
  read: Boolean(n.readAt),
  createdAt: n.createdAt,
});

/** The first note on each rejected piece of content the user wrote, by content id. */
async function rejectionNotes(userId, page) {
  const ids = page
    .filter((n) => n.type === "content_rejected" && n.contentId)
    .map((n) => n.contentId);
  if (ids.length === 0) return new Map();
  const found = await Content.find({ _id: { $in: ids }, createdBy: userId })
    .select("rejection.notes")
    .lean();
  return new Map(
    found
      .filter((content) => content.rejection?.notes?.[0])
      .map((content) => [String(content._id), content.rejection.notes[0]]),
  );
}

/** The newest notifications first. `before` (a notification id) gives the next page. */
export async function listNotifications(req, res) {
  const filter = { userId: req.user._id };
  const { before, read } = req.query;
  if (read !== undefined) {
    if (read !== "true" && read !== "false") throw new AppError(400, "read must be true or false");
    filter.readAt = read === "true" ? { $ne: null } : null;
  }
  if (before !== undefined) {
    if (!mongoose.isValidObjectId(before)) throw new AppError(400, "before must be an id");
    filter._id = { $lt: new mongoose.Types.ObjectId(String(before)) };
  }

  const found = await Notification.find(filter)
    .sort({ _id: -1 })
    .limit(PAGE_SIZE + 1)
    .lean();
  const page = found.slice(0, PAGE_SIZE);
  const [unread, total, notes] = await Promise.all([
    Notification.countUnread(req.user._id),
    // "All · 6" on the content admin's Notifications (217-166464)
    Notification.countDocuments({ userId: req.user._id }),
    rejectionNotes(req.user._id, page),
  ]);

  res.status(200).json({
    status: "success",
    unread,
    total,
    notifications: page.map((n) => view(n, notes)),
    next: found.length > PAGE_SIZE ? page.at(-1)._id : null,
  });
}

/** Marks one of the user's own notifications as read. */
export async function readNotification(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new AppError(404, "Notification not found");

  // Only the user's own. readAt keeps the time it was first read.
  const mine = { _id: { $eq: String(id) }, userId: req.user._id };
  await Notification.updateOne({ ...mine, readAt: null }, { $set: { readAt: new Date() } });
  const found = await Notification.findOne(mine).lean();
  if (!found) throw new AppError(404, "Notification not found");

  res.status(200).json({ status: "success", notification: view(found) });
}

/** Marks the user's own notifications as read, up to the newest one on their screen. */
export async function readAllNotifications(req, res) {
  const userId = req.user._id;
  const upTo = new mongoose.Types.ObjectId(String(req.body.lastNotificationId));
  const { modifiedCount } = await Notification.updateMany(
    { userId, _id: { $lte: upTo }, readAt: null },
    { $set: { readAt: new Date() } },
  );
  const unread = await Notification.countUnread(userId);
  res.status(200).json({ status: "success", read: modifiedCount, unread });
}

/** A child's summaries, newest first: the last 7 days, or ?from=YYYY-MM-DD&to=YYYY-MM-DD. */
export async function listChildSummaries(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");

  const query = summaryRangeSchema.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const today = dayOf(new Date(), settings.timeZone);
  const { from = addDays(today, -7), to = today } = query.data;
  if (from > to) throw new AppError(400, "from must not be after to");
  if (addDays(from, MAX_SUMMARY_DAYS) < to) {
    throw new AppError(400, `At most ${MAX_SUMMARY_DAYS} days at a time`);
  }

  const summaries = await DailySummary.find({
    childId: child._id,
    date: { $gte: from, $lte: to },
  })
    .sort({ date: -1 })
    .select("date facts lines")
    .lean();

  res.status(200).json({
    status: "success",
    summaries: summaries.map(({ _id, date, facts, lines }) => ({ id: _id, date, facts, lines })),
  });
}
