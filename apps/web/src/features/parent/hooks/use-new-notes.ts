import { useEffect, useState } from "react";
import { getSession } from "@/shared/session/session-store";
import { type FamilyPast, mergePast } from "@/features/parent/utils/past-sessions";
import {
  type PastSession,
  type SessionNote,
  isNewNote,
  listPastSessions,
} from "@/shared/api/past-sessions-api";

/** A past session whose note is new to the parent. */
export type NotedSession = PastSession & { note: SessionNote };

/** The sessions with a new note, the newest note first. */
export function newNotes({ sessions }: FamilyPast): NotedSession[] {
  return sessions
    .filter((session): session is NotedSession => isNewNote(session.note))
    .sort((a, b) => Date.parse(b.note.createdAt) - Date.parse(a.note.createdAt));
}

/**
 * The notes of every child's past sessions the parent has not seen yet. Empty while they load and
 * when they cannot be read: the card is an extra, and Past sessions says what went wrong.
 */
export function useNewNotes(kids: { id: string; status: string }[]): NotedSession[] {
  const [notes, setNotes] = useState<NotedSession[]>([]);
  const childIds = kids
    .filter((kid) => kid.status === "active")
    .map((kid) => kid.id)
    .join(",");
  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in" || !childIds) return;
    let live = true;
    void Promise.all(childIds.split(",").map((id) => listPastSessions(session.token, id))).then(
      (answers) => {
        const past = mergePast(answers);
        if (live) setNotes(past ? newNotes(past) : []);
      },
    );
    return () => {
      live = false;
    };
  }, [childIds]);
  return notes;
}
