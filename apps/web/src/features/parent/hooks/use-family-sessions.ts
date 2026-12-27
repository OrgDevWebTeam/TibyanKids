import { useCallback, useEffect, useState } from "react";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import {
  type FamilySessions,
  mergeFamily,
  withBooking,
  withoutBooking,
  withoutChildren,
} from "@/shared/utils/family-sessions";
import {
  type Booking,
  cancelBooking,
  createBooking,
  listAllTeachers,
  listBookings,
  listTeachers,
  openRoom,
  type NewBooking,
  type Room,
} from "@/shared/api/sessions-api";

export type FamilySessionsState =
  { status: "loading" } | { status: "failed" } | { status: "ready"; family: FamilySessions };

/**
 * Every child's teachers and weekly lessons (FE-09), loaded together, with booking, cancelling and
 * joining.
 * Only children whose consent is recorded (`active`) can have lessons, so only they are asked. A
 * family without one sees every teacher, and books nothing.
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
      if (!childIds) {
        const all = await listAllTeachers(session.token);
        if (all.ok) setState({ status: "ready", family: withoutChildren(all.data) });
        else if (!quietly) setState({ status: "failed" });
        return;
      }
      const answers = await Promise.all(
        childIds.split(",").map(async (childId) => {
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
   * Cancels the session for good ("Cancel this session?"): the weekly lesson ends, or a request the
   * teacher has not accepted is withdrawn, and it is gone for the family and the teacher, who are
   * both told. When it is already gone (404) it leaves the list; when it cannot be cancelled after
   * all (409: within 15 minutes) the lessons load again, so Cancel shows how things are now.
   */
  const cancel = useCallback(
    async (booking: Booking): Promise<ApiResult<Booking>> => {
      const session = getSession();
      if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
      const result = await cancelBooking(session.token, booking.childId, booking.id);
      if (result.ok || result.error.kind === "not-found") {
        setState((current) =>
          current.status === "ready"
            ? { status: "ready", family: withoutBooking(current.family, booking) }
            : current,
        );
      } else if (result.error.kind === "conflict") {
        void reload(true);
      }
      return result.ok ? { ok: true, data: booking } : result;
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
