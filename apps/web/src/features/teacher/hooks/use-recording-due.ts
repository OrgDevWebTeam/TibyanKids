import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { listGroupSessions, listPastGroupSessions } from "@/features/teacher/api/group-api";
import { listBookings } from "@/features/teacher/api/bookings-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import {
  type RecordingDuty,
  UPLOAD_PAGE,
  recordingDue,
} from "@/features/teacher/utils/recording-due";

// Looked at again at least this often, for a lesson booked meanwhile
const LONGEST_WAIT = 60 * 60_000;
// The API counts a session as over once its end has passed
const AFTER_CHANGE = 1000;

/**
 * Sends the teacher to the upload page of a group session that is over and has no recording, from
 * any of the teacher's pages: on each page change, when a session ends, and when the tab is opened
 * again. Not while a lesson is on or about to start. If the API cannot be read, nobody is sent.
 */
export function useRecordingDue(): RecordingDuty {
  const { locale } = useI18n();
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const shown = pathname.endsWith(UPLOAD_PAGE)
    ? (state as { groupSessionId?: string } | null)?.groupSessionId
    : undefined;
  const [lessonSoon, setLessonSoon] = useState(false);
  const refused = useRef(new Set<string>());

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;

    const check = async () => {
      window.clearTimeout(timer);
      const session = getSession();
      if (session.status !== "signed-in") return;
      const [past, groups, bookings] = await Promise.all([
        listPastGroupSessions(session.token),
        listGroupSessions(session.token),
        listBookings(session.token),
      ]);
      if (stopped) return;
      let wait = LONGEST_WAIT;
      if (past.ok && groups.ok && bookings.ok) {
        const now = Date.now();
        const answer = recordingDue(past.data, groups.data, bookings.data, now);
        setLessonSoon(answer.lessonSoon);
        if (answer.nextChange !== undefined) {
          wait = Math.min(wait, answer.nextChange - now + AFTER_CHANGE);
        }
        const due = answer.due.filter((id) => !refused.current.has(id));
        const [first] = due;
        // Already uploading one of them: the others come after it
        const there = shown !== undefined && due.includes(shown);
        if (first !== undefined && !there && !answer.lessonSoon) {
          void navigate(`/${locale}${UPLOAD_PAGE}`, {
            replace: true,
            state: { groupSessionId: first },
          });
        }
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void check(), wait);
    };

    // A sleeping computer's timers are late
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [pathname, shown, locale, navigate]);

  const onRefused = useCallback((sessionId: string) => {
    refused.current.add(sessionId);
  }, []);
  return { lessonSoon, onRefused };
}
