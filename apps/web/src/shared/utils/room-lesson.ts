import { type ApiResult } from "@/shared/api/client";
import { type GroupSession, openGroupRoom } from "@/shared/api/group-sessions-api";
import { type Booking, type Room, openRoom } from "@/shared/api/sessions-api";

/**
 * What a reminder needs of a session, one-to-one or group: whose it is, when it is next, and whether
 * its link is there. A weekly lesson's `Booking` is one as it is.
 */
export type RoomLesson = Pick<
  Booking,
  "id" | "teacherId" | "teacherName" | "childId" | "hasMeetingLink" | "nextLesson"
> & {
  /** A group session: `id` is the session's, and its room has its own route. */
  group?: true;
};

/** A group session the child has a seat in, as the reminders read a lesson. */
export const groupAsLesson = (session: GroupSession, childId: string): RoomLesson => ({
  id: session.id,
  teacherId: session.teacherId,
  ...(session.teacherName ? { teacherName: session.teacherName } : {}),
  childId,
  hasMeetingLink: session.hasMeetingLink,
  nextLesson: {
    date: session.startsAt.slice(0, 10),
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    topic: session.title,
  },
  group: true,
});

/** The Google Meet room of either kind, for Join. */
export const openLessonRoom = (token: string, lesson: RoomLesson): Promise<ApiResult<Room>> =>
  (lesson.group ? openGroupRoom : openRoom)(token, lesson.childId, lesson.id);
