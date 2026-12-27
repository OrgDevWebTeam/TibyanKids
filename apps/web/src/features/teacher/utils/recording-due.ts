import { JOIN_OPENS_MINUTES } from "@/shared/utils/family-sessions";
import { type PastGroupSession, type TeacherGroupSession } from "@/features/teacher/api/group-api";
import { type TeacherBooking } from "@/features/teacher/api/bookings-api";

// When the teacher is sent to upload the recording of a group session that is over. A lesson comes
// first: from 15 minutes before one starts until it ends, the teacher is left alone to teach it.

export const UPLOAD_PAGE = "/teacher/sessions/group";

/** What the teacher's layout tells its pages (useOutletContext). */
export type RecordingDuty = {
  /** A lesson is on, or starts within 15 minutes: the upload can wait until it ends. */
  lessonSoon: boolean;
  /** The server takes no video of this session: stop sending the teacher to it. */
  onRefused: (sessionId: string) => void;
};

type Times = { startsAt: string; endsAt: string };

export type DueCheck = {
  /** The sessions whose recording is missing, the oldest first. */
  due: string[];
  lessonSoon: boolean;
  /** When the answer can next change, in milliseconds; undefined with no lesson ahead. */
  nextChange?: number;
};

/** The session whose recording must be sent next. */
export function recordingDue(
  past: PastGroupSession[],
  groups: TeacherGroupSession[],
  bookings: TeacherBooking[],
  now: number,
): DueCheck {
  const lessons: Times[] = [
    ...groups,
    ...bookings.flatMap((booking) =>
      booking.approval !== "pending" && booking.nextLesson ? [booking.nextLesson] : [],
    ),
  ];
  const spans = lessons.map(({ startsAt, endsAt }) => ({
    opens: Date.parse(startsAt) - JOIN_OPENS_MINUTES * 60_000,
    ends: Date.parse(endsAt),
  }));
  const changes = spans.flatMap(({ opens, ends }) => [opens, ends]).filter((at) => at > now);
  return {
    due: past
      .filter((session) => session.needsRecording)
      .sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt))
      .map((session) => session.id),
    lessonSoon: spans.some(({ opens, ends }) => opens <= now && now < ends),
    ...(changes.length > 0 ? { nextChange: Math.min(...changes) } : {}),
  };
}
