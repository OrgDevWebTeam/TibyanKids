import { type Role } from "@tibyan/contracts/roles";
import { useSyncExternalStore } from "react";
import { setUnauthorizedHandler } from "@/shared/api/client";

/** The signed-in account, from the API's login or register answer. */
export type Account = { userId: string; roles: Role[]; familyId: string | null };

/** The child using the app after a correct PIN on G08. Only what the screens show. */
export type ActiveChild = { id: string; displayName: string };

/** A parent is signed in. `activeChild` is set only in child mode. */
export type SignedInSession = {
  status: "signed-in";
  token: string;
  account: Account;
  /** The parent's name from the API, for the dashboard's greeting and menu. */
  name?: string;
  /** The email the parent signed in with, for the parent profile. */
  email?: string;
  activeChild?: ActiveChild;
  /**
   * Set when a child signed in on their own device with the parent's QR
   * (docs/contracts/child-login.md): the token is the child's, works for this child only and ends
   * at `expiresAt`. Such a session opens the child area only.
   */
  childLogin?: { expiresAt: string };
};

/** Who is using the app right now. */
export type Session = { status: "signed-out" } | SignedInSession;

const SIGNED_OUT: Session = { status: "signed-out" };

// Where the session is kept (Osama, 13/12): with "Remember me" ticked at sign-in (the design's
// default), on this device, so a parent who comes back opens the dashboard without signing in
// again; unticked, in this tab only, until it closes. A reload keeps it either way. It lasts until
// signing out or until the API's token runs out (a JWT, 7 days by default, JWT_EXPIRES_IN; a
// password change ends every older token). Never in a cookie or the URL. Every API call checks
// the token again, and one the API refuses (401) signs the device out.
const STORAGE_KEY = "tibyan.session.v1";
// Set at the first sign-in of a parent or staff member, and kept after signing out: this device
// opens the sign-in page, not the landing page, next time (`entry.ts`).
const RETURNING_NAME = "tibyan.returning.v1";

type Keep = "device" | "tab";

function storage(keep: Keep): Storage | undefined {
  try {
    return keep === "device" ? localStorage : sessionStorage;
  } catch {
    // Storage missing or blocked by the browser: the session lives in memory only.
    return undefined;
  }
}

/** When a JWT stops working, in milliseconds, from its `exp`; undefined when it has none. */
export function tokenExpiry(token: string): number | undefined {
  const payload = token.split(".")[1];
  if (!payload) return undefined;
  try {
    const json: unknown = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    const exp = (json as { exp?: unknown }).exp;
    return typeof exp === "number" ? exp * 1000 : undefined;
  } catch {
    return undefined;
  }
}

/** True while the session's token, and a QR child's time, still work. */
function stillGood(session: SignedInSession, now: number): boolean {
  const expiry = tokenExpiry(session.token);
  if (expiry !== undefined && expiry <= now) return false;
  if (session.childLogin && Date.parse(session.childLogin.expiresAt) <= now) return false;
  return true;
}

function isSignedIn(value: unknown): value is SignedInSession {
  const session = value as Partial<SignedInSession> | null;
  return (
    typeof session === "object" &&
    session !== null &&
    session.status === "signed-in" &&
    typeof session.token === "string" &&
    typeof session.account === "object" &&
    session.account !== null &&
    Array.isArray(session.account.roles)
  );
}

function readKept(keep: Keep, now: number): SignedInSession | undefined {
  const store = storage(keep);
  const saved = store?.getItem(STORAGE_KEY);
  if (!saved) return undefined;
  try {
    const session: unknown = JSON.parse(saved);
    if (isSignedIn(session) && stillGood(session, now)) return session;
  } catch {
    // Not ours or damaged: drop it.
  }
  store?.removeItem(STORAGE_KEY);
  return undefined;
}

let current: Session = SIGNED_OUT;
let keep: Keep = "device";
const listeners = new Set<() => void>();

/**
 * Takes up the session kept in this tab or on this device, if it still works (at start-up, and
 * in the tests). Returns it.
 */
export function restoreSession(now = Date.now()): Session {
  const tab = readKept("tab", now);
  const device = tab ? undefined : readKept("device", now);
  keep = tab ? "tab" : "device";
  current = tab ?? device ?? SIGNED_OUT;
  return current;
}

restoreSession();

/** True when a parent or staff member has signed in on this device before. */
export function isReturningDevice(): boolean {
  return storage("device")?.getItem(RETURNING_NAME) === "1";
}

function update(next: Session) {
  current = next;
  for (const place of ["device", "tab"] as const) {
    const store = storage(place);
    if (next.status === "signed-in" && place === keep) {
      store?.setItem(STORAGE_KEY, JSON.stringify(next));
    } else {
      store?.removeItem(STORAGE_KEY);
    }
  }
  if (next.status === "signed-in" && !next.childLogin) {
    storage("device")?.setItem(RETURNING_NAME, "1");
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The current session, for route loaders and event handlers. Components use `useSession`. */
export function getSession(): Session {
  return current;
}

/**
 * Starts a session after sign-in. It replaces any previous session, active child included. It is
 * kept on this device unless `remember` is false ("Remember me" unticked): then in this tab only.
 */
export function signIn(
  token: string,
  account: Account,
  name?: string,
  email?: string,
  { remember = true }: { remember?: boolean } = {},
) {
  keep = remember ? "device" : "tab";
  update({ status: "signed-in", token, account, name, email });
}

/**
 * Starts a child's own session from the QR. The child is the active child from the start, and there
 * is no parent account behind it on this device.
 */
export function signInAsChild(token: string, child: ActiveChild, expiresAt: string) {
  // The child's own device: kept in this tab only, for the hour the QR gives.
  keep = "tab";
  update({
    status: "signed-in",
    token,
    account: { userId: child.id, roles: [], familyId: null },
    activeChild: child,
    childLogin: { expiresAt },
  });
}

/** Ends the session and forgets the token and the active child, on this device too. */
export function signOut() {
  update(SIGNED_OUT);
}

// A token the API refuses (expired, or ended by a password change elsewhere) ends the session
// here, and the visitor signs in again.
setUnauthorizedHandler((token) => {
  if (current.status !== "signed-in" || current.token !== token) return;
  const wasChild = Boolean(current.childLogin);
  signOut();
  const locale = window.location.pathname.split("/")[1] || "";
  // A QR child has no sign-in page of their own; their device goes back to the landing page.
  window.location.replace(`/${locale}${wasChild ? "" : "/sign-in"}`);
});

/**
 * Keeps the session after the parent changes their account: the new token a password change
 * answers with (every older token stops working), or the name or email they saved.
 */
export function updateSession(changes: { token?: string; name?: string; email?: string }) {
  if (current.status !== "signed-in") return;
  update({
    ...current,
    ...(changes.token ? { token: changes.token } : {}),
    ...(changes.name ? { name: changes.name } : {}),
    ...(changes.email ? { email: changes.email } : {}),
  });
}

/** Starts child mode. Replacing the child drops everything held for the previous one. */
export function setActiveChild(child: ActiveChild) {
  if (current.status !== "signed-in") return;
  update({ ...current, activeChild: child });
}

/** Leaves child mode (X05). */
export function clearActiveChild() {
  // A child signed in with a QR has no parent session to go back to: leaving ends the session.
  if (current.status === "signed-in" && current.childLogin) {
    update(SIGNED_OUT);
    return;
  }
  if (current.status !== "signed-in" || !current.activeChild) return;
  update({
    status: "signed-in",
    token: current.token,
    account: current.account,
    name: current.name,
    email: current.email,
  });
}

/** The current session; the component re-renders when it changes. */
export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession, getSession);
}
