import { settings } from "../../../shared/settings/platformSettings.js";
import Booking from "../../teaching/models/Booking.js";
import GroupSession from "../../teaching/models/GroupSession.js";
import GroupEnrollment from "../../teaching/models/GroupEnrollment.js";
import Family from "../../accounts/models/Family.js";
import User from "../../accounts/models/User.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import AppError from "../../../shared/AppError.js";
import { assignedChildFor, bookedChildFor } from "../../teaching/services/assignedChild.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { meetingAtEnd } from "../../teaching/services/meetingUrl.js";
import { sessionWindow } from "../../teaching/services/lessonRoom.js";
import { giveRoom } from "../../teaching/controllers/lessonRoomController.js";
import { sendAdminVideoLink } from "../../teaching/controllers/sessionVideoController.js";
import {
  groupFields,
  weeklyFields,
  accepted,
  weekly,
  describe,
  recordingsOf,
  seatsThatCount,
  present,
} from "./adminSessionsController.js";

/** The error when the session does not exist. */
const missing = () => new AppError(404, "Session not found");

/** Finds a session by its key: a group session's id, or a booking's id and date. */
async function resolveSession(key, now, room = false) {
  if (!/^[a-f0-9]{24}(_\d{4}-\d{2}-\d{2})?$/.test(key)) throw missing();
  const [id, date] = key.split("_");
  const source = date
    ? await Booking.findOne({ _id: { $eq: id }, ...accepted })
        .select(weeklyFields + (room ? " childId familyId assignmentId" : ""))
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

/** One session with everything the admin may see of it. */
export async function sessionDetails(req, res) {
  const row = await resolveSession(req.params.id, new Date());
  const { source, occurrence, target, item } = row;
  const [session] = await present([row]);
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

/** The parents who booked a session, with how many places each has; nothing about the children. */
export async function sessionParents(req, res) {
  const { source, item } = await resolveSession(req.params.id, new Date(), true);
  const seats =
    item.type === "individual"
      ? [source]
      : seatsThatCount(
          item,
          source,
          await GroupEnrollment.find({ sessionId: source._id })
            .select("familyId status cancelledAt createdAt")
            .lean(),
        );
  const byFamily = Map.groupBy(seats, (seat) => String(seat.familyId));
  const families = await Family.find({ _id: { $in: [...byFamily.keys()] } })
    .select("parentId")
    .lean();
  const parentOf = new Map(families.map((family) => [String(family._id), family.parentId]));
  const users = await User.find({ _id: { $in: [...parentOf.values()] } })
    .select("name email")
    .lean();
  const byId = new Map(users.map((user) => [String(user._id), user]));
  const parents = [...byFamily].map(([familyId, taken]) => {
    const user = byId.get(String(parentOf.get(familyId)));
    return {
      id: user?._id ?? null,
      name: user?.name ?? null,
      email: user?.email ?? null,
      children: taken.length,
    };
  });
  parents.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
  res
    .set("Cache-Control", "no-store")
    .json({ status: "success", seats: source.seats ?? null, parents });
}

/** Whether a past session's meeting link or recording can be opened. */
export async function historicalLink(req, res) {
  res.set("Cache-Control", "no-store");
  const { kind, id } = req.params;
  if (!["meeting", "recording"].includes(kind)) throw missing();
  const { item, source, target } = await resolveSession(id, new Date());
  if (item.state !== "completed") throw new AppError(409, "Session is not completed");
  const video = kind === "recording" && (await recordingsOf([item])).get(id);
  const url = item.meeting === "historical" && meetingAtEnd(source, item.endsAt);
  if (kind === "recording" ? !video : !url) throw missing();
  // Watching children is sensitive access: no link without its audit event
  await recordAudit({
    actor: req.user,
    action: "session.link_accessed",
    target,
    meta: { field: kind, requestId: id },
  });
  if (video) return sendAdminVideoLink(req, res, video);
  res.json({ status: "success", url });
}

/** The Meet link of a session that is not over; an admin gets it at any time before the end. */
export async function sessionRoom(req, res) {
  res.set("Cache-Control", "no-store");
  const now = new Date();
  const { source, item, target } = await resolveSession(req.params.id, now, true);
  if (!["open", "scheduled"].includes(item.meeting)) throw new AppError(409, "Room unavailable");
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
  const window = sessionWindow(item, new Date());
  return giveRoom(req, res, {
    window: window && { ...window, open: true },
    meetingUrl: source.meetingUrl,
    target,
  });
}
