import { useCallback, useEffect, useRef, useState } from "react";
import { type ChildLesson, childLessonNow } from "@/features/sessions/child-lesson";
import { openMeet } from "@/features/sessions/open-meet";
import { listGroupSessions } from "@/features/sessions/group-sessions-api";
import { type RoomLesson, groupAsLesson, openLessonRoom } from "@/features/sessions/room-lesson";
import { listBookings, listTeachers } from "@/features/sessions/sessions-api";
import { getSession } from "@/lib/session/session-store";

// The child's reminder of a booked lesson or group session, 15 minutes before it (Osama, 15/12). A child's login may
// not read /notifications, but it may read its own lessons and ask for their room, so the reminder
// comes from the lessons: they are read every minute while the page is on screen.

const READ_MS = 60_000;
/** The clock is looked at more often than the API is asked, so the reminder comes on time. */
const CLOCK_MS = 10_000;

/** Reminders the child closed, until the page is loaded again. */
const closed = new Set<string>();

export type ChildLessonReminder = {
  lesson: ChildLesson;
  /** Missing when the API does not tell: a child's own login may not read the teachers. */
  teacherName?: string;
  /** Whether the pet says it; once closed, it stays in the bell. */
  speaking: boolean;
  close: () => void;
  joining: boolean;
  failed: boolean;
  join: () => Promise<void>;
};

export function useChildLesson(): ChildLessonReminder | undefined {
  const [bookings, setBookings] = useState<RoomLesson[]>([]);
  const [groups, setGroups] = useState<RoomLesson[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [teachers, setTeachers] = useState<ReadonlyMap<string, string>>(new Map());
  const [groupTeachers, setGroupTeachers] = useState<ReadonlyMap<string, string>>(new Map());
  const [closedKey, setClosedKey] = useState<string>();
  const [joining, setJoining] = useState(false);
  const [failed, setFailed] = useState(false);

  const read = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in" || !session.activeChild) return;
    if (document.visibilityState === "hidden") return;
    const childId = session.activeChild.id;
    const [weekly, group] = await Promise.all([
      listBookings(session.token, childId),
      listGroupSessions(session.token, childId),
    ]);
    // A failed read keeps the lessons already known.
    if (weekly.ok) setBookings(weekly.data);
    if (group.ok) {
      const mine = group.data.filter((item) => item.enrolled);
      setGroups(mine.map((item) => groupAsLesson(item, childId)));
      // The group's teacher comes with it: a child's own login may not read the teachers.
      setGroupTeachers(
        new Map(
          mine.flatMap((item) =>
            item.teacherName ? [[item.teacherId, item.teacherName] as const] : [],
          ),
        ),
      );
    }
    setNow(new Date());
  }, []);

  useEffect(() => {
    void read();
    const reading = window.setInterval(() => void read(), READ_MS);
    const clock = window.setInterval(() => setNow(new Date()), CLOCK_MS);
    const onVisible = () => void read();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(reading);
      window.clearInterval(clock);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [read]);

  const lesson = childLessonNow([...bookings, ...groups], now);
  const teacherId = lesson?.booking.teacherId;
  const asked = useRef(new Set<string>());
  useEffect(() => {
    const session = getSession();
    if (!teacherId || session.status !== "signed-in" || !session.activeChild) return;
    if (asked.current.has(teacherId)) return;
    asked.current.add(teacherId);
    void listTeachers(session.token, session.activeChild.id).then((result) => {
      if (!result.ok) return;
      setTeachers(
        new Map(
          result.data.teachers.flatMap(({ id, name }) => (name ? [[id, name] as const] : [])),
        ),
      );
    });
  }, [teacherId]);

  if (!lesson) return undefined;
  const { booking, next, minutesLeft } = lesson;
  const teacherName = teachers.get(booking.teacherId) ?? groupTeachers.get(booking.teacherId);
  // Closed early, the pet says it once more when the link is there and when the lesson starts.
  const day = `${booking.id}:${next.date}`;
  const key = `${day}:${booking.hasMeetingLink ? "link" : ""}:${minutesLeft > 0 ? "soon" : "on"}`;

  function closeAs(name: string) {
    closed.add(name);
    setClosedKey(name);
  }

  async function join() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setFailed(false);
    setJoining(true);
    const opened = await openMeet(() => openLessonRoom(session.token, booking));
    setJoining(false);
    if (opened) return closeAs(day);
    setFailed(true);
    // Cancelled, or the link was taken away: shows how the lesson is now.
    void read();
  }

  return {
    lesson,
    ...(teacherName ? { teacherName } : {}),
    speaking: closedKey !== key && closedKey !== day && !closed.has(key) && !closed.has(day),
    close: () => closeAs(key),
    joining,
    failed,
    join,
  };
}
