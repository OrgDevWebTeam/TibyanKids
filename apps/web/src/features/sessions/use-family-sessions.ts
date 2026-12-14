import { useCallback, useEffect, useState } from "react";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import {
  type FamilySessions,
  mergeFamily,
  withBooking,
  withLesson,
  withoutBooking,
} from "./family-sessions";
import {
  type Booking,
  cancelLesson,
  createBooking,
  listBookings,
  listTeachers,
  openRoom,
  type NewBooking,
  type Room,
} from "./sessions-api";

export type FamilySessionsState =
  { status: "loading" } | { status: "failed" } | { status: "ready"; family: FamilySessions };

/**
 * Every child's teachers and weekly lessons (FE-09), loaded together, with booking, cancelling and
 * joining.
 * Only children whose consent is recorded (`active`) can have lessons, so only they are asked.
 */
export function useFamilySessions(kids: { id: string; status: string }[]) {
  const [state, setState] = useState<FamilySessionsState>({ status: "loading" });
  const childIds = kids
    .filter((kid) => kid.status === "active")
    .map((kid) => kid.id)
    .join(",");

  /** Loads everything again; `quietly` keeps what is shown until the answers arrive. */
  const reload = useCallback(
    async (quietly = false) => {
      const session = getSession();
      if (session.status !== "signed-in") return;
      if (!quietly) setState({ status: "loading" });
      const ids = childIds ? childIds.split(",") : [];
      const answers = await Promise.all(
        ids.map(async (childId) => {
          const [teachers, bookings] = await Promise.all([
            listTeachers(session.token, childId),
            listBookings(session.token, childId),
          ]);
          return { childId, teachers, bookings };
        }),
      );
      const family = mergeFamily(answers);
      if (family) setState({ status: "ready", family });
      else if (!quietly) setState({ status: "failed" });
    },
    [childIds],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  const book = useCallback(
    async (childId: string, slot: NewBooking): Promise<ApiResult<Booking>> => {
      const session = getSession();
      if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
      const result = await createBooking(session.token, childId, slot);
      // Someone else took the time (409), or the teacher left (404): show the times as they are now.
      if (!result.ok && (result.error.kind === "conflict" || result.error.kind === "not-found")) {
        void reload(true);
      }
      if (result.ok) {
        setState((current) =>
          current.status === "ready"
            ? { status: "ready", family: withBooking(current.family, result.data) }
            : current,
        );
      }
      return result;
    },
    [reload],
  );

  /**
   * Cancels the lesson's next date only (the design's "Cancel this session?"): the weekly lesson
   * goes on, with the date after it. A weekly lesson that is gone (404) leaves the list; when it
   * cannot be cancelled after all (409: too late, already cancelled or started) the lessons load
   * again, so Cancel shows how things are now.
   */
  const cancel = useCallback(
    async (booking: Booking): Promise<ApiResult<Booking>> => {
      const session = getSession();
      if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
      const date = booking.nextLesson?.date;
      if (!date) return { ok: false, error: { kind: "conflict" } };
      const result = await cancelLesson(session.token, booking.childId, booking.id, date);
      if (result.ok) {
        setState((current) =>
          current.status === "ready"
            ? { status: "ready", family: withLesson(current.family, result.data) }
            : current,
        );
      } else if (result.error.kind === "not-found") {
        setState((current) =>
          current.status === "ready"
            ? { status: "ready", family: withoutBooking(current.family, booking) }
            : current,
        );
      } else if (result.error.kind === "conflict") {
        void reload(true);
      }
      return result;
    },
    [reload],
  );

  /**
   * The lesson's Google Meet room, for Join. When it is not open after all (409: not time yet, or
   * the teacher took the link away) or the lesson is gone (404), the lessons load again so Join
   * shows how things are now.
   */
  const join = useCallback(
    async (booking: Booking): Promise<ApiResult<Room>> => {
      const session = getSession();
      if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
      const result = await openRoom(session.token, booking.childId, booking.id);
      if (!result.ok && (result.error.kind === "conflict" || result.error.kind === "not-found")) {
        void reload(true);
      }
      return result;
    },
    [reload],
  );

  return { state, reload, book, cancel, join };
}
