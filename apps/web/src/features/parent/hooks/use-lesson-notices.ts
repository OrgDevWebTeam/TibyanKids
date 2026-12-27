import { useEffect, useRef, useState } from "react";
import { type ParentNotification, listNotifications } from "@/shared/api/notifications-api";
import { listGroupSessions } from "@/shared/api/group-sessions-api";
import { groupAsLesson } from "@/shared/utils/room-lesson";
import { listTeachers, readLesson } from "@/shared/api/sessions-api";
import { getSession } from "@/shared/session/session-store";
import { type LiveLesson, isLive } from "@/features/parent/utils/live-lesson";

// The reminder of a booked lesson or group session (Figma "Parent Dashboard", 14 · Sessions, "Session link
// notification (pop-up)"): the API writes it 15 minutes before the lesson, for booked lessons only,
// and does not push it, so the dashboard asks for the inbox while it is on screen. The notice has no
// link: the teacher saves it on the lesson, and Join asks for it.

const CHECK_MS = 60_000;

/** Notices whose pop-up has opened, until the page is loaded again: each opens it once. */
const shown = new Set<string>();

/** The sessions of the children that start soon. */
export function useLessonNotices(kids: { id: string; status: string }[]) {
  const [lessons, setLessons] = useState<ReadonlyMap<string, LiveLesson>>(new Map());
  const [now, setNow] = useState(() => new Date());
  /** The notice the bell's pop-up opens for: unread, with the teacher's link saved. */
  const [popUp, setPopUp] = useState<string>();
  /** What the last look at the inbox counted, anew every time. */
  const [inbox, setInbox] = useState<{ unread: number }>();
  const known = useRef(new Map<string, LiveLesson>());
  const childIds = kids
    .filter((kid) => kid.status === "active")
    .map((kid) => kid.id)
    .join(",");

  useEffect(() => {
    // Without a child there are no lessons, but the bell still counts the family's notices
    const ids = childIds ? childIds.split(",") : [];
    let current = true;

    /** The group session a child has a seat in, and the time zone, which comes with the teachers. */
    async function groupLesson(token: string, childId: string, id: string, before?: LiveLesson) {
      const [sessions, teachers] = await Promise.all([
        listGroupSessions(token, childId),
        before ? undefined : listTeachers(token, childId),
      ]);
      if (!sessions.ok) return before;
      const session = sessions.data.find((item) => item.id === id && item.enrolled);
      const zone = before?.familyTimeZone ?? (teachers?.ok && teachers.data.familyTimeZone);
      if (!session || !zone) return undefined;
      return {
        booking: groupAsLesson(session, childId),
        familyTimeZone: zone,
        ...(session.teacherName ? { teacherName: session.teacherName } : {}),
      };
    }

    async function lessonOf(token: string, item: ParentNotification) {
      const before = known.current.get(item.id);
      // Only the link can still change: until the teacher saves it, the lesson is read again.
      if (before?.booking.hasMeetingLink) return before;
      const { childId, bookingId, groupSessionId } = item;
      if (!childId || !ids.includes(childId)) return undefined;
      if (groupSessionId) return groupLesson(token, childId, groupSessionId, before);
      if (!bookingId) return undefined;
      const lesson = await readLesson(token, childId, bookingId);
      if (!lesson.ok) return before;
      let teacherName = before?.teacherName;
      if (!teacherName) {
        const teachers = await listTeachers(token, childId);
        const { teacherId } = lesson.data.booking;
        teacherName = teachers.ok
          ? teachers.data.teachers.find((teacher) => teacher.id === teacherId)?.name
          : undefined;
      }
      return { ...lesson.data, ...(teacherName ? { teacherName } : {}) };
    }

    async function check() {
      const session = getSession();
      if (session.status !== "signed-in" || document.visibilityState === "hidden") return;
      const inbox = await listNotifications(session.token);
      if (!inbox.ok || !current) return;
      setInbox({ unread: inbox.data.unread });
      const time = new Date();
      const found = new Map<string, LiveLesson>();
      let next: string | undefined;
      for (const item of inbox.data.notifications) {
        if (item.type !== "lesson_starting") continue;
        // A lesson of another day needs no question to the API.
        if (time.getTime() - Date.parse(item.createdAt) > 24 * 60 * CHECK_MS) continue;
        const lesson = await lessonOf(session.token, item);
        if (!lesson || !isLive(lesson, item.createdAt, time)) continue;
        found.set(item.id, lesson);
        if (!item.read && lesson.booking.hasMeetingLink && !shown.has(item.id)) next ??= item.id;
      }
      if (!current) return;
      known.current = found;
      setLessons(found);
      setNow(time);
      if (next) {
        shown.add(next);
        setPopUp(next);
      }
    }

    void check();
    const timer = window.setInterval(() => void check(), CHECK_MS);
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      current = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [childIds]);

  return { lessons, now, popUp, inbox };
}
