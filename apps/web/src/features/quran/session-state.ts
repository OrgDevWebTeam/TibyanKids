import { type AiDecision, type AiFinding } from "@tibyan/contracts/ai";
import { type QuranSession, type WordTiming } from "./quran-api";

// The Quran session screen (FE-01, FE-15): Figma "Child World · 6–8", section 12, "Quran planet"
// in the cockpit. Each state of the design is one screen here:
//   1  notice        the AI notice, before the child's first recording
//   2  listen-first  "First, listen to the ayah": it plays by itself after the pet's line (a tap on
//                    Listen when the browser blocks that); Record unlocks once the ayah was heard
//   3                "Listening…": listen-first while the reference recitation plays
//   4  ayah          "Your turn! Tap the mic and recite"
//   5  recording     "I'm listening… recite at your own pace", Stop
//      mic-off       "Ask a parent to turn on the microphone" (kept from section 16)
//      checking      "Checking your recitation…" (kept from section 16)
//   6  correct       "Masha'Allah! That sounded right", Next ayah
//   7  incorrect     the word to practise in yellow
//   9  record-again  "We couldn't hear you clearly": a try, like a wrong one
//      not-sure      "…Your teacher will listen to this one", Next ayah (kept from section 16)
//      moved-on      the third wrong or unclear try of the ayah: "That's okay! Your teacher will help
//                    us with this ayah", Next ayah (FEEDBACK_RETRY_LIMIT_MOVE_ON; the API moved on)
//   10               "1 minute left": the pet's message over the screen (not a screen of its own)
//   11 ended         the celebration
// The recitation plays only when the API serves it; without it an ayah opens on 4. While it plays,
// the word being said lights up; on 7 the word to practise plays once, and again when tapped.

export type SessionScreen =
  | "notice"
  | "listen-first"
  | "ayah"
  | "recording"
  | "mic-off"
  | "checking"
  | "correct"
  | "incorrect"
  | "record-again"
  | "not-sure"
  | "moved-on"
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
  /** The reference recitation plays: each ayah opens on "First, listen to the ayah". */
  listenFirst: boolean;
  /** The XP the completed session gave, for the celebration. */
  xp: number;
  /** The XP of the ayah just recited, beside the stars of "correct". */
  ayahXp: number;
};

export type SessionAction =
  | { type: "notice-accepted" }
  | { type: "listened" }
  | { type: "record-started" }
  | { type: "mic-denied" }
  | { type: "record-cancelled" }
  | { type: "record-stopped" }
  /** `session` when the session counted the unclear recording as a try. */
  | { type: "record-again"; session?: QuranSession; xp?: number }
  | {
      type: "checked";
      decision: AiDecision;
      findings: AiFinding[];
      session: QuranSession;
      xp?: number;
      ayahXp?: number;
    }
  | { type: "failed" }
  | { type: "next" }
  | { type: "ended"; session?: QuranSession };

export function startSession(
  session: QuranSession,
  noticeSeen: boolean,
  listenFirst = false,
): SessionState {
  const opening: SessionScreen = listenFirst ? "listen-first" : "ayah";
  return {
    screen: session.status !== "active" ? "ended" : noticeSeen ? opening : "notice",
    session,
    ayah: session.currentAyah,
    findings: [],
    failed: false,
    listenFirst,
    xp: 0,
    ayahXp: 0,
  };
}

/** Where a new ayah opens: on listening first when the recitation plays. */
const ayahOpening = (state: SessionState): SessionScreen =>
  state.listenFirst ? "listen-first" : "ayah";

/** The screens with "Next ayah". */
export const CAN_GO_ON: SessionScreen[] = ["correct", "not-sure", "moved-on"];

/**
 * A wrong try after which the API moved on anyway: the retry limit (three wrong tries), so the ayah
 * went to the teacher.
 */
const movedOn = (
  ayah: number,
  { decision, session }: { decision: AiDecision; session: QuranSession },
) => decision === "error" && session.forTeacher.includes(ayah);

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
      return state.screen === "notice" ? { ...state, screen: ayahOpening(state) } : state;
    case "listened":
      return state.screen === "listen-first" ? { ...state, screen: "ayah" } : state;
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
    case "record-again": {
      if (state.screen !== "checking") return state;
      const session = action.session ?? state.session;
      // The last unclear try: the session moved on, and the ayah went to the teacher
      const gone = session.status !== "active" || session.currentAyah !== state.ayah;
      return { ...state, screen: gone ? "moved-on" : "record-again", session, xp: action.xp ?? 0 };
    }
    case "checked": {
      if (state.screen !== "checking") return state;
      // The result is shown for the ayah just recited, even though the session moved on.
      const screen = movedOn(state.ayah, action) ? "moved-on" : AFTER_CHECK[action.decision];
      return {
        ...state,
        screen,
        session: action.session,
        xp: action.xp ?? 0,
        ayahXp: action.ayahXp ?? 0,
        // Only "incorrect" marks the words to practise.
        findings: screen === "incorrect" ? action.findings : [],
      };
    }
    case "failed":
      return state.screen === "checking" ? { ...state, screen: "ayah", failed: true } : state;
    case "next":
      if (!CAN_GO_ON.includes(state.screen)) return state;
      return state.session.status === "active"
        ? { ...state, screen: ayahOpening(state), ayah: state.session.currentAyah, findings: [] }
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

/** The index (from 0) of the word being said at `ms` into the recitation, or -1 between words. */
export function wordAt(words: WordTiming[], ms: number): number {
  return words.findIndex(({ startMs, endMs }) => ms >= startMs && ms < endMs);
}

/** The words to practise, by index from 0, in the order of the ayah and each once. */
export function practisedWords(findings: AiFinding[]): number[] {
  const indexes = findings.map((finding) => finding.wordIndex).filter((index) => index >= 1);
  return [...new Set(indexes)].sort((a, b) => a - b).map((index) => index - 1);
}

/** Wrong and unclear tries of an ayah before the session moves on: the API's RETRY_LIMIT. */
export const RETRY_LIMIT = 3;

/** True when the child's next try of this ayah is the last before the session moves on. */
export function lastTryNext(session: QuranSession, ayah: number): boolean {
  const wrong = session.tries.filter((t) => t.ayah === ayah && t.decision === "error").length;
  const unclear = session.unclearTries.filter((t) => t.ayah === ayah).length;
  return wrong + unclear === RETRY_LIMIT - 1;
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
