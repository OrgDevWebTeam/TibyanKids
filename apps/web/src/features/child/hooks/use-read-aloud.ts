import { useEffect, useRef, useState } from "react";
import { type ReadingMarks, readAloud } from "@/features/child/api/arabic-api";
import { type Reading, afterReading } from "@/features/child/utils/read-word";
import { useRecorder } from "@/shared/hooks/use-recorder";
import { getSession } from "@/shared/session/session-store";

/**
 * Where a reading is: the pet is still speaking ("listening"), the child's turn, recording, the
 * AI is checking it, or it is done (read right, or read three times).
 */
export type ReadPhase = "listening" | "turn" | "recording" | "checking" | "done";

type ReadAloudOptions = {
  childId: string;
  stage: "words" | "sentences";
  code: string;
  /** Readings before this one, on any device. */
  triesBefore: number;
  /** The pet says lines (its bubble shows them), then `then`. */
  speak: (keys: string[], then?: () => void) => void;
  /** What the pet says when the child moves on after the last try. */
  nextLine: string;
  /** The pet saying the word or the sentence itself (its own clip). */
  itemLine: string;
  onDone: (xp: number) => void;
};

/** The pet's last words on a reading show this long at least, as the lesson's praise does. */
const PRAISE_MS = 1400;

/**
 * Reading a word or a sentence aloud: records it, sends it to the AI check, and says what the pet
 * says after it (read-word.ts). Three tries, then the child moves on.
 */
export function useReadAloud({
  childId,
  stage,
  code,
  triesBefore,
  speak,
  nextLine,
  itemLine,
  onDone,
}: ReadAloudOptions) {
  const [phase, setPhase] = useState<ReadPhase>("listening");
  /** What the last reading did not have as written, shown until the next one. */
  const [marks, setMarks] = useState<ReadingMarks>({ words: [], letters: [] });
  const tries = useRef(triesBefore);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const send = async (audio: Blob) => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setPhase("checking");
    speak(["arabic-checking"]);
    const result = await readAloud(session.token, childId, stage, code, {
      audio,
      clientAttemptId: crypto.randomUUID(),
    });
    if (!alive.current) return;
    const reading: Reading = result.ok ? result.data : { kind: "failed" };
    const next = afterReading(tries.current, reading, nextLine, itemLine);
    if (reading.kind === "checked" && !reading.accepted && reading.marks && !next.done) {
      setMarks(reading.marks);
    }
    tries.current = next.tries;
    if (!next.done) {
      // The child's turn comes once the pet has said what it says: never two voices at once.
      setPhase("listening");
      speak(next.lines, () => {
        if (alive.current) setPhase("turn");
      });
      return;
    }
    setPhase("done");
    const said = new Promise<void>((resolve) => speak(next.lines, resolve));
    const shown = new Promise<void>((resolve) => setTimeout(resolve, PRAISE_MS));
    await Promise.all([said, shown]);
    if (alive.current) onDone(reading.kind === "checked" ? reading.xp : 0);
  };

  const recorder = useRecorder((audio) => {
    if (audio) void send(audio);
  });

  async function record() {
    speak([]);
    setMarks({ words: [], letters: [] });
    const started = await recorder.start();
    if (started === "recording") {
      setPhase("recording");
      return;
    }
    setPhase("listening");
    speak(["mic-off"], () => {
      if (alive.current) setPhase("turn");
    });
  }

  async function stop() {
    const audio = await recorder.stop();
    if (audio) void send(audio);
    else setPhase("turn");
  }

  return { phase, setPhase, record, stop, marks };
}
