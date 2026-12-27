import { logIn } from "@/shared/session/account";

// The parent password gate out of the child's world (Figma "Parent Dashboard", section 16, and
// "Child World · 6–8", section 0l). The API's own sign-in checks the password; nothing of it is
// kept here. The sign-in does not count tries per family, so the design's 5 tries and 60 seconds
// are counted here, in this tab, so that closing the pop-up or a reload does not start them again.
// Under it, the API's own limit on failed sign-ins (429) still holds.

export const GATE_TRIES = 5;
export const GATE_LOCK_MS = 60_000;

const STORAGE_NAME = "tibyan.parent-gate.v1";

/** Wrong passwords so far, and until when the gate is locked (0: it is open). */
export type GateState = { wrong: number; lockedUntil: number };

const OPEN: GateState = { wrong: 0, lockedUntil: 0 };

/** The state as it stands at `now`: a lock that is over starts the tries again. */
export function gateAt(state: GateState, now: number): GateState {
  return state.lockedUntil !== 0 && state.lockedUntil <= now ? OPEN : state;
}

/** One more wrong password: the fifth one locks the gate. */
export function afterWrong(state: GateState, now: number): GateState {
  const wrong = gateAt(state, now).wrong + 1;
  return wrong >= GATE_TRIES ? lockedFrom(now) : { wrong, lockedUntil: 0 };
}

/** The gate locked from `now`. */
export function lockedFrom(now: number): GateState {
  return { wrong: GATE_TRIES, lockedUntil: now + GATE_LOCK_MS };
}

/** What is left of the lock, as the design writes it: "0:59". */
export function lockTime(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The gate's wrong tries that were kept. */
export function readGate(now: number): GateState {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(STORAGE_NAME) ?? "null");
    const { wrong, lockedUntil } = (saved ?? OPEN) as GateState;
    if (Number.isInteger(wrong) && Number.isFinite(lockedUntil)) {
      return gateAt({ wrong, lockedUntil }, now);
    }
  } catch {
    // Storage blocked, or not ours: the gate starts open.
  }
  return OPEN;
}

/** Keeps the gate's wrong tries. */
export function saveGate(state: GateState) {
  try {
    sessionStorage.setItem(STORAGE_NAME, JSON.stringify(state));
  } catch {
    // Storage blocked: the API's own limit still holds.
  }
}

export type GateCheck = "accepted" | "wrong" | "rate-limited" | "failed";

/** Checks the parent's password with the API's sign-in. The session stays as it is. */
export async function checkParentPassword(
  email: string | undefined,
  password: string,
): Promise<GateCheck> {
  if (!email) return "failed";
  const result = await logIn(email, password);
  if (result.ok) return "accepted";
  if (result.error.kind === "unauthorized") return "wrong";
  return result.error.kind === "rate-limited" ? "rate-limited" : "failed";
}
