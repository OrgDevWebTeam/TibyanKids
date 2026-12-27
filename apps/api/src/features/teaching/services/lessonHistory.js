// What the teacher's and the parent's lists of past lessons share (FE-08): the range of days asked
// for, and who joined each weekly lesson.
import AppError from "../../../shared/AppError.js";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import { addDays, dayOf } from "../../../shared/days.js";

// The default range, and the longest one a single request may ask for
const DEFAULT_DAYS = 28;
const MAX_DAYS = 90;

/** The days to show, from `?from=&to=` already checked by pastLessonsQuerySchema. */
export function historyRange({ from, to }, timeZone) {
  const today = dayOf(new Date(), timeZone);
  const range = { from: from ?? addDays(today, -DEFAULT_DAYS), to: to ?? today };
  if (range.from > range.to) throw new AppError(400, "from must not be after to");
  if (addDays(range.from, MAX_DAYS) < range.to) {
    throw new AppError(400, `At most ${MAX_DAYS} days at a time`);
  }
  return range;
}

/**
 * Adds `joined` to these weekly lessons ({ bookingId, opensAt, endsAt, ... }) and takes `opensAt`
 * away: who was given the booking's link while it was open. The room routes write `lesson.joined`
 * each time, so the audit log already says who came.
 */
export async function withJoined(lessons) {
  if (lessons.length === 0) return [];
  const joins = await AuditEvent.find({
    action: "lesson.joined",
    targetType: "Booking",
    targetId: { $in: lessons.map((lesson) => lesson.bookingId) },
    createdAt: {
      $gte: new Date(Math.min(...lessons.map((lesson) => lesson.opensAt))),
      $lte: new Date(Math.max(...lessons.map((lesson) => lesson.endsAt))),
    },
  })
    .select("targetId actorRole createdAt")
    .lean();

  const joinsByBooking = Map.groupBy(joins, (join) => String(join.targetId));
  return lessons.map(({ opensAt, ...lesson }) => {
    const inRoom = (joinsByBooking.get(String(lesson.bookingId)) ?? []).filter(
      (join) => join.createdAt >= opensAt && join.createdAt <= lesson.endsAt,
    );
    return {
      ...lesson,
      joined: {
        teacher: inRoom.some((join) => join.actorRole === "teacher"),
        // Through the parent's login, or the child's own (QR) login
        child: inRoom.some((join) => ["parent", "child"].includes(join.actorRole)),
      },
    };
  });
}
