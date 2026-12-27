import { type AiDecision, type AiFinding } from "@tibyan/contracts/ai";
import { type QuranSession, type WordTiming } from "@/shared/api/quran-api";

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
//   7  incorrect     the words to practise in yellow, a sure haraka among them (policy v4)
//   9  record-again  "We couldn't hear you clearly": a try, like a wrong one
//      read-again    the checker listened and was not sure: "Let's read it once more!", a try like
//                    a wrong one (tajweed_taxonomy_and_feedback.md §4 rule 1). Every word it
//                    suspects (UNSURE_WORD) and every sure haraka is marked and played
//      not-sure      the AI gave no answer, so the API moved on: "…Your teacher will listen to your
//                    recitation", Next ayah (kept from section 16)
//      moved-on      the third wrong, unsure or unclear try of the ayah: the pet says how it ended
//                    ("not right yet", "not sure", or not heard), and that the teacher will help,
//                    Next ayah (FEEDBACK_RETRY_LIMIT_MOVE_ON)
//   10               "1 minute left": the pet's message over the screen (not a screen of its own)
//   11 ended         the celebration, with how many of the session's ayat were read right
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
  | "read-again"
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
  /** "moved-on": how the ayah's last try ended, for the pet's last word on it. */
  endedAs?: AyahEnd;
};

/** How an ayah's last try ended, when the child moves on without reading it right. */
export type AyahEnd = "error" | "uncertain" | "unclear";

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

/** True when the session has left this ayah: a later one, or it ended. */
const leftAyah = (session: QuranSession, ayah: number) =>
  session.status !== "active" || session.currentAyah !== ayah;

/**
 * The screen after a checked try. A wrong or unsure try keeps the child on the ayah until the
 * retry limit, when the API moves on and the ayah goes to the teacher. An unsure answer the API
 * moved on from at once means the AI failed.
 */
function afterCheck(ayah: number, decision: AiDecision, session: QuranSession): SessionScreen {
  if (decision === "accepted") return "correct";
  if (!leftAyah(session, ayah)) return decision === "error" ? "incorrect" : "read-again";
  const last = session.tries.filter((t) => t.ayah === ayah).pop();
  return decision === "uncertain" && last?.aiFailed ? "not-sure" : "moved-on";
}

/** The screens on which the child can start a recording. */
const CAN_RECORD: SessionScreen[] = ["ayah", "incorrect", "record-again", "read-again"];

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
      const movedOn = leftAyah(session, state.ayah);
      return {
        ...state,
        screen: movedOn ? "moved-on" : "record-again",
        session,
        xp: action.xp ?? 0,
        endedAs: movedOn ? "unclear" : undefined,
      };
    }
    case "checked": {
      if (state.screen !== "checking") return state;
      // The result is shown for the ayah just recited, even though the session moved on.
      const screen = afterCheck(state.ayah, action.decision, action.session);
      return {
        ...state,
        screen,
        session: action.session,
        xp: action.xp ?? 0,
        ayahXp: action.ayahXp ?? 0,
        endedAs:
          screen === "moved-on" && action.decision !== "accepted" ? action.decision : undefined,
        // "incorrect" marks the words to practise, "read-again" the words the checker suspects,
        // "correct" a madd held too short (a hint).
        findings:
          screen === "incorrect"
            ? action.findings
            : screen === "read-again"
              ? suspectedWords(action.findings)
              : screen === "correct"
                ? action.findings.filter((finding) => finding.code === MADD)
                : [],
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

/**
 * How sure the checker must be of a word on an unsure try to name it (the user's choice,
 * 2026-12-17). Under the decision bar (0.95), so the try stays a read-again, never "wrong".
 */
export const UNSURE_WORD = 0.8;

/**
 * The session's score for the celebration: the ayat it recited (checked or unclear) and how many
 * of them were read right. Undefined when it recited none (it ended by its time).
 */
export function sessionScore(session: QuranSession): { right: number; total: number } | undefined {
  const recited = new Set([...session.tries, ...session.unclearTries].map((t) => t.ayah));
  if (recited.size === 0) return undefined;
  const right = new Set(session.tries.filter((t) => t.decision === "accepted").map((t) => t.ayah));
  return { right: right.size, total: recited.size };
}

/**
 * A madd held too short: on an accepted ayah at the advanced level, a hint and never a stop (the
 * AI's policy, 2026-12-20). Its word is coloured on "correct" and the pet says to stretch it.
 */
export const MADD = "ERR_TAJ_MADD_SHORT";

/** A haraka finding: the AI sends one only when it is sure (policy v4, HARAKA_STOP). */
export const HARAKA = "ERR_PRON_HARAKA";

/** The AI's bar for a haraka mistake (services/ai/app/policy.py HARAKA_STOP). */
export const SURE_HARAKA = 0.98;

/**
 * On an unsure try: every word finding the checker is fairly sure of (UNSURE_WORD), and every sure
 * haraka (the user's choice, 2026-12-17: all of them, not only the likeliest).
 */
export const suspectedWords = (findings: AiFinding[]): AiFinding[] =>
  findings.filter(
    (finding) =>
      (finding.category === "memorization" && finding.confidence >= UNSURE_WORD) ||
      (finding.code === HARAKA && finding.confidence >= SURE_HARAKA),
  );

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

/** Wrong, unsure and unclear tries of an ayah before the session moves on: the API's RETRY_LIMIT. */
export const RETRY_LIMIT = 3;

/** True when the child's next try of this ayah is the last before the session moves on. */
export function lastTryNext(session: QuranSession, ayah: number): boolean {
  const kept = session.tries.filter(
    (t) =>
      t.ayah === ayah && (t.decision === "error" || (t.decision === "uncertain" && !t.aiFailed)),
  ).length;
  const unclear = session.unclearTries.filter((t) => t.ayah === ayah).length;
  return kept + unclear === RETRY_LIMIT - 1;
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
