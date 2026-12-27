import { useCallback, useEffect, useState } from "react";
import { getSession } from "@/shared/session/session-store";
import {
  addMissionNote,
  finishSuggestion,
  type FamilyMission,
  listMissions,
  observeMission,
  type Observation,
  type WeeklyValue,
} from "@/shared/api/missions-api";

export type MissionsState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; missions: FamilyMission[]; weeklyValue?: WeeklyValue };

export type ObservationAnswer = {
  status: Observation;
  note?: string;
  clientObservationId: string;
};

/** What adding a note came to; "closed": the 24 hours are over, or it already has one. */
export type AddNoteResult = "saved" | "closed" | "failed";

/**
 * A child's missions and the parent's observations (P03, FR-FAM-002), for Family Tasks and the
 * dashboard's Today's tasks. `savedText` is announced to screen readers after an answer is saved.
 * Without `week` these are the latest missions; with it (any day of the week, YYYY-MM-DD), that
 * week's.
 */
export function useChildMissions(childId: string, savedText: string, week?: string) {
  const [state, setState] = useState<MissionsState>({ status: "loading" });
  const [announcement, setAnnouncement] = useState("");

  const reload = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setState({ status: "loading" });
    const result = await listMissions(session.token, childId, week);
    setState(result.ok ? { status: "ready", ...result.data } : { status: "failed" });
  }, [childId, week]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const observe = useCallback(
    async (mission: FamilyMission, answer: ObservationAnswer): Promise<boolean> => {
      const session = getSession();
      if (session.status !== "signed-in") return false;
      setAnnouncement("");
      const result = await observeMission(session.token, childId, mission.id, answer);
      if (!result.ok) return false;
      // The mission is done: show it with the answer, without loading the list again.
      setState((current) =>
        current.status === "ready"
          ? {
              ...current,
              missions: current.missions.map((item) =>
                item.id === mission.id
                  ? {
                      ...item,
                      status: "completed",
                      completedAt: new Date().toISOString(),
                      observation: { status: answer.status, note: answer.note },
                    }
                  : item,
              ),
            }
          : current,
      );
      setAnnouncement(savedText);
      return true;
    },
    [childId, savedText],
  );

  /** Marks a suggestion for the parent done. */
  const finish = useCallback(
    async (mission: FamilyMission): Promise<boolean> => {
      const session = getSession();
      if (session.status !== "signed-in") return false;
      setAnnouncement("");
      const result = await finishSuggestion(session.token, childId, mission.id);
      if (!result.ok) return false;
      const completedAt = new Date().toISOString();
      setState((current) =>
        current.status === "ready"
          ? {
              ...current,
              missions: current.missions.map((item) =>
                item.id === mission.id ? { ...item, status: "completed", completedAt } : item,
              ),
            }
          : current,
      );
      setAnnouncement(savedText);
      return true;
    },
    [childId, savedText],
  );

  const addNote = useCallback(
    async (mission: FamilyMission, note: string): Promise<AddNoteResult> => {
      const session = getSession();
      if (session.status !== "signed-in") return "failed";
      setAnnouncement("");
      const result = await addMissionNote(session.token, childId, mission.id, note);
      if (!result.ok) return result.error.kind === "conflict" ? "closed" : "failed";
      setState((current) =>
        current.status === "ready"
          ? {
              ...current,
              missions: current.missions.map((item) =>
                item.id === mission.id ? { ...item, additionalNote: note } : item,
              ),
            }
          : current,
      );
      setAnnouncement(savedText);
      return "saved";
    },
    [childId, savedText],
  );

  return { state, announcement, reload, observe, finish, addNote };
}
