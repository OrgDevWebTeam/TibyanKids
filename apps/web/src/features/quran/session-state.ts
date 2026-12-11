import { type AiDecision, type AiFinding } from "@tibyan/contracts/ai";
import { type QuranSession } from "./quran-api";

// The Quran session screen (FE-01, FE-15): Figma "Child World · 6–8", section 16, "Quran planet ·
// Ayah session". Each state of the design is one screen here:
//   01 notice        the AI notice, before the child's first recording
//   02 ayah          the ayah, "Tap to record"
//   04 recording     "Recording · 0:04", "Tap to stop", "Start again"
//   04b mic-off      "Ask a parent to turn on the microphone"
//   05 checking      "Checking your recitation…"
//   06 correct       "Masha'Allah!", next ayah in 3…
//   07 incorrect     the word to practise in yellow, "Record again"
//   08 record-again  "We couldn't hear a clear voice…", "Record again"
//   09 not-sure      "…Your teacher will listen to this one", "Next ayah"
//   10              "1 minute left": a warning over any screen (not a screen of its own)
//   11 ended         the summary
// 03 "Listening to the Sheikh" (and "Listen to the word" in 07) plays the reference recitation,
// which is not licensed for families yet and the product has no sounds: not built.

export type SessionScreen =
  | "notice"
  | "ayah"
  | "recording"
  | "mic-off"
  | "checking"
  | "correct"
  | "incorrect"
  | "record-again"
  | "not-sure"
  | "ended";

export type SessionState = {
  screen: SessionScreen;
  session: QuranSession;
  /** The ayah on screen: the one just recited while its result shows, then the session's. */
  ayah: number;
  /** The checker's findings for the ayah on screen ("incorrect": the words to practise). */
  findings: AiFinding[];
  /** The last recording could not be sent or counted: the child can record it again. */
  failed: boolean;
};

export type SessionAction =
  | { type: "notice-accepted" }
  | { type: "record-started" }
  | { type: "mic-denied" }
  | { type: "record-cancelled" }
  | { type: "record-stopped" }
  | { type: "record-again" }
  | {
      type: "checked";
      decision: AiDecision;
      findings: AiFinding[];
      session: QuranSession;
    }
  | { type: "failed" }
  | { type: "next" }
  | { type: "ended"; session?: QuranSession };

export function startSession(session: QuranSession, noticeSeen: boolean): SessionState {
  return {
    screen: session.status !== "active" ? "ended" : noticeSeen ? "ayah" : "notice",
    session,
    ayah: session.currentAyah,
    findings: [],
    failed: false,
  };
}

/** The screens on which the child can start a recording. */
const CAN_RECORD: SessionScreen[] = ["ayah", "incorrect", "record-again"];

const AFTER_CHECK: Record<AiDecision, SessionScreen> = {
  accepted: "correct",
  error: "incorrect",
  uncertain: "not-sure",
};

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  if (state.screen === "ended") return state;
  switch (action.type) {
    case "notice-accepted":
      return state.screen === "notice" ? { ...state, screen: "ayah" } : state;
    case "record-started":
      return CAN_RECORD.includes(state.screen) || state.screen === "mic-off"
        ? { ...state, screen: "recording", failed: false }
        : state;
    case "mic-denied":
      return CAN_RECORD.includes(state.screen) ? { ...state, screen: "mic-off" } : state;
    case "record-cancelled":
      return state.screen === "recording" ? { ...state, screen: "ayah" } : state;
    case "record-stopped":
      return state.screen === "recording" ? { ...state, screen: "checking" } : state;
    case "record-again":
      return state.screen === "checking" ? { ...state, screen: "record-again" } : state;
    case "checked":
      // The result is shown for the ayah just recited, even though the session moved on.
      return state.screen === "checking"
        ? {
            ...state,
            screen: AFTER_CHECK[action.decision],
            session: action.session,
            findings: action.decision === "error" ? action.findings : [],
          }
        : state;
    case "failed":
      return state.screen === "checking" ? { ...state, screen: "ayah", failed: true } : state;
    case "next":
      if (state.screen !== "correct" && state.screen !== "not-sure") return state;
      return state.session.status === "active"
        ? { ...state, screen: "ayah", ayah: state.session.currentAyah, findings: [] }
        : { ...state, screen: "ended" };
    case "ended":
      return { ...state, screen: "ended", session: action.session ?? state.session };
  }
}

/** The words of the ayah, each marked when the checker found something to practise in it. */
export function ayahWords(text: string, findings: AiFinding[]) {
  const marked = new Set(findings.map((finding) => finding.wordIndex));
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word, index) => ({ word, practise: marked.has(index + 1) }));
}

/** The tiles of the summary (state 11). XP has no API, so its tile is not shown. */
export function sessionSummary(session: QuranSession) {
  return {
    // "accepted" and "uncertain" both move on, so every ayah before the current one is done.
    completed: session.status === "completed" ? session.ayatInSurah : session.currentAyah - 1,
    needPractice: new Set(session.tries.filter((t) => t.decision === "error").map((t) => t.ayah))
      .size,
    forTeacher: session.forTeacher.length,
  };
}

/** "9:48" for 588 seconds. */
export function clock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

// The AI notice is shown once per child on this device, before their first recording; it can
// be opened again from the session's top bar (SECURITY-GATES, manual check C).
const NOTICE_KEY = "tibyan.quran.noticeSeen";

export function noticeSeen(childId: string): boolean {
  try {
    const seen = JSON.parse(localStorage.getItem(NOTICE_KEY) ?? "[]") as unknown;
    return Array.isArray(seen) && seen.includes(childId);
  } catch {
    return false;
  }
}

export function rememberNotice(childId: string): void {
  try {
    const seen = JSON.parse(localStorage.getItem(NOTICE_KEY) ?? "[]") as unknown;
    const ids = Array.isArray(seen) ? seen.filter((id) => typeof id === "string") : [];
    if (!ids.includes(childId)) localStorage.setItem(NOTICE_KEY, JSON.stringify([...ids, childId]));
  } catch {
    // Private mode or storage full: the notice shows again next time.
  }
}
