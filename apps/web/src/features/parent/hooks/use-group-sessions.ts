import { useCallback, useEffect, useState } from "react";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import {
  type FamilyGroupSession,
  mergeGroupSessions,
} from "@/features/parent/utils/group-sessions";
import {
  leaveSeat,
  listAllGroupSessions,
  listGroupSessions,
  openGroupRoom,
  takeSeat,
} from "@/shared/api/group-sessions-api";
import { type Room } from "@/shared/api/sessions-api";

export type GroupSessionsState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; sessions: FamilyGroupSession[] };

const SIGNED_OUT = { ok: false, error: { kind: "unauthorized" } } as const;

/**
 * The family's group sessions, with taking seats, giving them back and joining. A family with no
 * active child sees all of them, for nobody.
 */
export function useGroupSessions(kids: { id: string; status: string }[]) {
  const [state, setState] = useState<GroupSessionsState>({ status: "loading" });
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
        const all = await listAllGroupSessions(session.token);
        if (all.ok) {
          const sessions = all.data.map((item) => ({
            ...item,
            childIds: [],
            seatedIds: [],
            overPlanIds: [],
          }));
          setState({ status: "ready", sessions });
        } else if (!quietly) setState({ status: "failed" });
        return;
      }
      const answers = await Promise.all(
        childIds.split(",").map(async (childId) => ({
          childId,
          sessions: await listGroupSessions(session.token, childId),
        })),
      );
      const sessions = mergeGroupSessions(answers);
      if (sessions) setState({ status: "ready", sessions });
      else if (!quietly) setState({ status: "failed" });
    },
    [childIds],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  /**
   * Asks for each child in turn, as the API takes one at a time, then shows how things are now. The
   * answer is the first refusal, if any: the other children's seats stand.
   */
  const forEach = useCallback(
    async (
      ids: string[],
      ask: (token: string, childId: string) => Promise<ApiResult<unknown>>,
    ): Promise<ApiResult<unknown>> => {
      const session = getSession();
      if (session.status !== "signed-in") return SIGNED_OUT;
      let answer: ApiResult<unknown> = { ok: true, data: undefined };
      for (const childId of ids) {
        const result = await ask(session.token, childId);
        if (answer.ok && !result.ok) answer = result;
      }
      await reload(true);
      return answer;
    },
    [reload],
  );

  const book = useCallback(
    ({ id }: FamilyGroupSession, ids: string[]) =>
      forEach(ids, (token, childId) => takeSeat(token, childId, id)),
    [forEach],
  );

  const leave = useCallback(
    ({ id, seatedIds }: FamilyGroupSession) =>
      forEach(seatedIds, async (token, childId) => {
        const result = await leaveSeat(token, childId, id);
        // Given back already, on another device.
        return !result.ok && result.error.kind === "not-found"
          ? { ok: true, data: undefined }
          : result;
      }),
    [forEach],
  );

  /** The family joins together: one child's seat opens the room. */
  const join = useCallback(
    async ({ id, seatedIds }: FamilyGroupSession): Promise<ApiResult<Room>> => {
      const session = getSession();
      const childId = seatedIds[0];
      if (session.status !== "signed-in" || !childId) return SIGNED_OUT;
      const result = await openGroupRoom(session.token, childId, id);
      if (!result.ok) void reload(true);
      return result;
    },
    [reload],
  );

  return { state, reload, book, leave, join };
}
