import { z } from "zod";
import { settings } from "../config/platformSettings.js";
import Booking from "../Models/Booking.js";
import GroupSession from "../Models/GroupSession.js";
import GroupEnrollment from "../Models/GroupEnrollment.js";
import User from "../Models/User.js";
import ConsentRecord from "../Models/ConsentRecord.js";
import AuditEvent from "../Models/AuditEvent.js";
import AppError from "../utils/AppError.js";
import { invalidInput } from "../middlewares/validate.js";
import { assignedChildFor, bookedChildFor } from "../teaching/assignedChild.js";
import { recordAudit } from "../utils/audit.js";
import { MEETING_URL, meetingAtEnd } from "../teaching/meetingUrl.js";
import { lessonWindow, lessonTimes, sessionWindow, topicOf } from "../teaching/lessonRoom.js";
import { weekdayOf } from "../planner/planDay.js";
import { dayOf, addDays } from "../summaries/days.js";
import { giveRoom } from "./lessonRoomController.js";

const search = z.string().trim().max(100).default("");
const query = z
  .object({
    teacher: search,
    title: search,
    state: z.enum(["live", "upcoming", "completed", "cancelled"]).optional(),
    page: z.coerce.number().int().min(1).max(1000000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(8),
  })
  .strict();
const common = "teacherId minutes status cancelledAt createdAt meetingUrl +meetingHistory";
const groupFields = common + " title startsAt endsAt";
const weeklyFields =
  common + " weekday start timeZone startsOn acceptedAt title topic topics skipped";
// A parent's request has no lessons until the teacher accepts it, and never any when declined
const accepted = { approval: { $ne: "pending" } };
const missing = () => new AppError(404, "Session not found");

// A booking repeats indefinitely. Include elapsed dates, explicit skips and the current
// or next occurrence, never an arbitrary number of future weeks.
function* weekly(b, now) {
  // No lesson before the teacher accepted it, nor before the first day the parent picked
  const since = b.acceptedAt ?? b.createdAt;
  const booked = dayOf(since, b.timeZone);
  const first = b.startsOn && b.startsOn > booked ? b.startsOn : booked;
  const next = b.status === "active" ? lessonWindow(b, now) : null;
  const last = next?.date ?? dayOf(b.cancelledAt ?? now, b.timeZone);
  const skipped = new Map(b.skipped.map((s) => [s.date, s.at]));
  const start = addDays(first, (7 + b.weekday - weekdayOf(first)) % 7);
  for (let date = start; date <= last; date = addDays(date, 7)) {
    const { startsAt, closesAt: endsAt } = lessonTimes(b, date);
    if (startsAt < since) continue;
    if (b.cancelledAt && startsAt >= b.cancelledAt) break;
    yield { date, startsAt, endsAt, cancelledAt: skipped.get(date), title: topicOf(b, date) };
  }
  // A series cancellation is one event, not a cancellation for every future week.
  if (b.status === "cancelled" && b.cancelledAt) {
    const cancel = lessonWindow(b, b.cancelledAt);
    if (cancel && cancel.startsAt >= b.cancelledAt)
      yield {
        ...cancel,
        endsAt: cancel.closesAt,
        cancelledAt: b.cancelledAt,
        title: topicOf(b, cancel.date),
      };
  }
  for (const [date, at] of skipped) {
    if (date <= last) continue;
    const { startsAt, closesAt: endsAt } = lessonTimes(b, date);
    yield { date, startsAt, endsAt, cancelledAt: at, title: topicOf(b, date) };
  }
}

export function sessionState({ startsAt, endsAt }, cancelled, now) {
  return cancelled
    ? "cancelled"
    : now < startsAt
      ? "upcoming"
      : now < endsAt
        ? "live"
        : "completed";
}
function describe(source, occurrence, now) {
  const { startsAt, endsAt, title, date, cancelledAt } = occurrence;
  const cancelled =
    !!cancelledAt ||
    (!date && source.status === "cancelled") ||
    !!(date && source.cancelledAt && source.cancelledAt >= startsAt && source.cancelledAt < endsAt);
  const state = sessionState(occurrence, cancelled, now);
  const available =
    !cancelled &&
    MEETING_URL.test(state === "completed" ? meetingAtEnd(source, endsAt) : source.meetingUrl);
  return {
    id: date ? source._id + "_" + date : String(source._id),
    type: date ? "individual" : "group",
    title,
    startsAt,
    endsAt,
    minutes: source.minutes,
    state,
    meeting: available
      ? state === "completed"
        ? "historical"
        : sessionWindow({ startsAt, minutes: source.minutes }, now)?.open
          ? "open"
          : "scheduled"
      : "unavailable",
    recordingUrl: null,
  };
}

// The recording provider must authorize each exact session occurrence. No storage is assumed.
async function recordingLinks(req, items) {
  const provider = req.app.locals.sessionRecordings;
  const ids = items.filter((item) => item.state === "completed").map((item) => item.id);
  if (!provider || !ids.length) return new Map();
  const links = await provider.authorizedLinks(req.user, ids);
  const safe = new Map();
  for (const id of ids) {
    const value = links.get(id);
    if (typeof value !== "string" || !URL.canParse(value)) continue;
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.hostname !== "meet.google.com" &&
      provider.origins.has(url.origin)
    )
      safe.set(id, url.href);
  }
  return safe;
}
async function present(rows, req) {
  const ids = rows.filter((r) => r.item.type === "group").map((r) => r.source._id);
  const [teachers, seats, recordings] = await Promise.all([
    User.find({ _id: { $in: rows.map((r) => r.source.teacherId) } })
      .select("name")
      .lean(),
    ids.length
      ? GroupEnrollment.find({ sessionId: { $in: ids } })
          .select("sessionId status cancelledAt createdAt -_id")
          .lean()
      : [],
    recordingLinks(
      req,
      rows.map((r) => r.item),
    ),
  ]);
  const byTeacher = new Map(teachers.map((t) => [String(t._id), t.name]));
  const byGroup = Map.groupBy(seats, (s) => String(s.sessionId));
  return rows.map(({ item, source }) => {
    const cutoff = source.cancelledAt ?? source.startsAt;
    const count =
      item.type === "individual"
        ? 1
        : (byGroup.get(item.id) ?? []).filter((seat) => {
            if (item.state === "upcoming") return seat.status === "active";
            return (
              seat.createdAt <= cutoff && (seat.status === "active" || seat.cancelledAt >= cutoff)
            );
          }).length;
    return {
      ...item,
      recordingAvailable: recordings.has(item.id),
      teacher: byTeacher.get(String(source.teacherId)) ?? null,
      children: count,
    };
  });
}

export async function listSessions(req, res) {
  const parsed = query.safeParse(req.query);
  if (!parsed.success) return invalidInput(res, parsed.error.issues);
  const { teacher, title, state, page, limit } = parsed.data;
  const now = new Date();
  const names = teacher
    ? new Set(
        (
          await User.find({
            name: { $regex: teacher.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" },
          })
            .select("_id")
            .lean()
        ).map((t) => String(t._id)),
      )
    : null;
  const order = { live: 0, upcoming: 1, completed: 2, cancelled: 2 };
  const compare = ({ item: a }, { item: b }) =>
    order[a.state] - order[b.state] ||
    (a.startsAt - b.startsAt) * (order[a.state] === 2 ? -1 : 1) ||
    a.id.localeCompare(b.id);
  const matches = [];
  // Count every matching occurrence, but retain only the requested prefix and a small sort buffer.
  const end = page * limit;
  let filtered = 0;
  let total = 0;
  function collect(source, occurrence) {
    total++;
    if (names && !names.has(String(source.teacherId))) return;
    if (title && !occurrence.title?.toLowerCase().includes(title.toLowerCase())) return;
    const item = describe(source, occurrence, now);
    if (state && state !== item.state) return;
    filtered++;
    matches.push({ source, item });
    if (matches.length >= Math.max(256, 2 * end)) {
      matches.sort(compare);
      matches.length = end;
    }
  }
  for await (const g of GroupSession.find().select(groupFields).lean().cursor()) collect(g, g);
  for await (const b of Booking.find(accepted).select(weeklyFields).lean().cursor()) {
    for (const occurrence of weekly(b, now)) collect(b, occurrence);
  }
  matches.sort(compare);
  const items = await present(matches.slice((page - 1) * limit, page * limit), req);
  res.set("Cache-Control", "no-store").json({
    status: "success",
    timeZone: settings.timeZone,
    total,
    filtered,
    page,
    pages: Math.ceil(filtered / limit),
    items,
  });
}

async function resolveSession(key, now, room = false) {
  if (!/^[a-f0-9]{24}(_\d{4}-\d{2}-\d{2})?$/.test(key)) throw missing();
  const [id, date] = key.split("_");
  const source = date
    ? await Booking.findOne({ _id: { $eq: id }, ...accepted })
        .select(weeklyFields + (room ? " childId assignmentId" : ""))
        .lean()
    : await GroupSession.findById(id).select(groupFields).lean();
  if (!source) throw missing();
  let occurrence = date ? null : source;
  if (date) {
    for (const candidate of weekly(source, now)) {
      if (candidate.date === date) {
        occurrence = candidate;
        break;
      }
    }
  }
  if (!occurrence) throw missing();
  return {
    source,
    occurrence,
    item: describe(source, occurrence, now),
    target: { type: date ? "Booking" : "GroupSession", id: source._id },
  };
}

export async function sessionDetails(req, res) {
  const row = await resolveSession(req.params.id, new Date());
  const { source, occurrence, target, item } = row;
  const [session] = await present([row], req);
  const activity = [{ event: item.type === "group" ? "created" : "booked", at: source.createdAt }];
  if (occurrence.cancelledAt) activity.push({ event: "cancelled", at: occurrence.cancelledAt });
  const times = sessionWindow(item, item.startsAt);
  if (times) {
    const access = await AuditEvent.find({
      action: "lesson.joined",
      actorRole: "teacher",
      targetType: target.type,
      targetId: target.id,
      result: "success",
      createdAt: { $gte: times.opensAt, $lt: times.closesAt },
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .select("createdAt")
      .lean();
    for (const entry of access) activity.push({ event: "teacherAccess", at: entry.createdAt });
  }
  res.set("Cache-Control", "no-store").json({
    status: "success",
    timeZone: settings.timeZone,
    session,
    activity: activity.sort((a, b) => b.at - a.at),
  });
}

export async function historicalLink(req, res) {
  res.set("Cache-Control", "no-store");
  const { kind, id } = req.params;
  if (!["meeting", "recording"].includes(kind)) throw missing();
  const { item, source, target } = await resolveSession(id, new Date());
  if (item.state !== "completed") throw new AppError(409, "Session is not completed");
  const url =
    kind === "meeting"
      ? item.meeting === "historical"
        ? meetingAtEnd(source, item.endsAt)
        : null
      : (await recordingLinks(req, [item])).get(id);
  if (!url) throw missing();
  await recordAudit({
    actor: req.user,
    action: "session.link_accessed",
    target,
    meta: { field: kind, requestId: id },
  });
  res.json({ status: "success", url });
}

export async function sessionRoom(req, res) {
  res.set("Cache-Control", "no-store");
  const now = new Date();
  const { source, item, target } = await resolveSession(req.params.id, now, true);
  if (item.meeting !== "open") throw new AppError(409, "Room unavailable");
  if (!(await User.exists({ _id: source.teacherId, status: "active", role: "teacher" })))
    throw missing();
  const members =
    item.type === "individual"
      ? [source]
      : await GroupEnrollment.find({ sessionId: source._id, status: "active" })
          .select("assignmentId childId")
          .lean();
  for (const member of members) {
    // As for the teacher: before the first lesson a child is booked and not assigned yet
    const found = member.assignmentId
      ? await assignedChildFor(source.teacherId, member.childId)
      : await bookedChildFor(source.teacherId, { ...member, teacherId: source.teacherId });
    if (
      !found ||
      (member.assignmentId && String(found.assignment._id) !== String(member.assignmentId)) ||
      !(await ConsentRecord.hasActiveConsent(member.childId))
    )
      throw missing();
  }
  return giveRoom(req, res, {
    window: sessionWindow(item, new Date()),
    meetingUrl: source.meetingUrl,
    target,
  });
}
