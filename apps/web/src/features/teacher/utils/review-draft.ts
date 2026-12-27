import { useEffect, useState } from "react";
import { NOTE_MAX } from "@/features/teacher/components/recitation-notes";

// The draft is kept in this tab only (sessionStorage), until the review is sent.
const DRAFT_PREFIX = "tibyan.recitation-draft.";

type Draft = { text: string; savedAt: string };

/** The answer the teacher began. */
function readDraft(noteId: string): Draft | undefined {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(DRAFT_PREFIX + noteId) ?? "null");
    if (
      value &&
      typeof value === "object" &&
      "text" in value &&
      "savedAt" in value &&
      typeof value.text === "string" &&
      typeof value.savedAt === "string"
    ) {
      return { text: value.text.slice(0, NOTE_MAX), savedAt: value.savedAt };
    }
  } catch {
    // A draft that cannot be read is no draft.
  }
  return undefined;
}

/** Keeps the answer until it is sent. */
function writeDraft(noteId: string, draft: Draft | undefined) {
  try {
    if (draft) sessionStorage.setItem(DRAFT_PREFIX + noteId, JSON.stringify(draft));
    else sessionStorage.removeItem(DRAFT_PREFIX + noteId);
  } catch {
    // Storage may be full or blocked; the note still goes with the review.
  }
}

/** The note being written, saved as a draft a moment after the teacher stops typing. */
export function useDraft(noteId: string | undefined) {
  const [draft, setDraft] = useState<{ text: string; savedAt?: string; dirty?: boolean }>({
    text: "",
  });
  useEffect(() => {
    setDraft(noteId ? (readDraft(noteId) ?? { text: "" }) : { text: "" });
  }, [noteId]);
  useEffect(() => {
    if (!noteId || draft.savedAt || !draft.dirty) return;
    const timer = window.setTimeout(() => {
      const savedAt = new Date().toISOString();
      const kept = draft.text.trim() !== "";
      writeDraft(noteId, kept ? { text: draft.text, savedAt } : undefined);
      // An emptied note is no draft: the line goes back to "Draft saves automatically".
      setDraft((value) =>
        value.text === draft.text
          ? { ...value, dirty: false, savedAt: kept ? savedAt : undefined }
          : value,
      );
    }, 800);
    return () => window.clearTimeout(timer);
  }, [noteId, draft]);
  const change = (text: string) => setDraft({ text, dirty: true });
  const clear = () => {
    if (noteId) writeDraft(noteId, undefined);
    setDraft({ text: "" });
  };
  return { text: draft.text, savedAt: draft.savedAt, change, clear };
}
