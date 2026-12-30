import { type Role } from "@tibyan/contracts/roles";
import { useSyncExternalStore } from "react";
import { setUnauthorizedHandler } from "@/shared/api/client";

/** The signed-in account, from the API's login or register answer. */
export type Account = { userId: string; roles: Role[]; familyId: string | null };

/** The child using the app after a correct PIN on G08. Only what the screens show. */
export type ActiveChild = { id: string; displayName: string };

/** A parent is signed in. `activeChild` is set only in child mode. */
type SignedInSession = {
  status: "signed-in";
  token: string;
  account: Account;
  /** The parent's name from the API, for the dashboard's greeting and menu. */
  name?: string;
  /** The email the parent signed in with, for the parent profile. */
  email?: string;
  activeChild?: ActiveChild;
  /** The child whose PIN page was opened here: the parent's pages stay closed until the parent gate accepts. */
  handedTo?: string;
  /** Set when a child signed in with the parent's QR: the token works for this child and the child area only. */
  childLogin?: { expiresAt: string };
};

/** Who is using the app right now. */
export type Session = { status: "signed-out" } | SignedInSession;

const SIGNED_OUT: Session = { status: "signed-out" };

// Where the session is kept: this device with "Remember me", else this tab only. Never a cookie or the URL.
const STORAGE_KEY = "tibyan.session.v1";
// Kept after signing out, so this device opens the sign-in page next time (`entry.ts`).
const RETURNING_NAME = "tibyan.returning.v1";

type Keep = "device" | "tab";

/** Where a session is kept: the device or this tab. */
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

/** Whether a kept session is whole. */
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

/** The session kept there, unless it is too old. */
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

/** Takes up the kept session, if it still works. */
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

/** Changes the session, keeps it and tells the pages. */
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

/** Listens for changes of the session. */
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

/** Starts a session after sign-in. */
export function signIn(
  token: string,
  account: Account,
  name?: string,
  email?: string,
  { remember = true }: { remember?: boolean } = {},
) {
  // Kept on this device, or only in this tab without "Remember me"
  keep = remember ? "device" : "tab";
  update({ status: "signed-in", token, account, name, email });
}

/** Starts a child's own session from the QR, with no parent behind it. */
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

// A token the API refuses ends the session here, and the visitor signs in again.
setUnauthorizedHandler((token) => {
  if (current.status !== "signed-in" || current.token !== token) return;
  const wasChild = Boolean(current.childLogin);
  signOut();
  const locale = window.location.pathname.split("/")[1] || "";
  // A QR child has no sign-in page of their own; their device goes back to the landing page.
  window.location.replace(`/${locale}${wasChild ? "" : "/sign-in"}`);
});

/** Keeps the session after the account changed. */
export function updateSession(changes: { token?: string; name?: string; email?: string }) {
  // A password change answers with a new token, and every older one stops working
  if (current.status !== "signed-in") return;
  update({
    ...current,
    ...(changes.token ? { token: changes.token } : {}),
    ...(changes.name ? { name: changes.name } : {}),
    ...(changes.email ? { email: changes.email } : {}),
  });
}

/** Puts the device in this child's hands: only their PIN and their world open on it. */
export function handTo(childId: string) {
  if (current.status !== "signed-in" || current.handedTo === childId) return;
  update({ ...current, handedTo: childId });
}

/** Puts the device back in the parent's hands. Only for the parent gate, once it accepted. */
export function takeBack() {
  if (current.status !== "signed-in") return;
  update({ ...current, activeChild: undefined, handedTo: undefined });
}

/** True when another page of this browser handed the device over after this one read the session. */
export function wasHandedMeanwhile(now = Date.now()): boolean {
  if (current.status !== "signed-in" || current.activeChild || current.handedTo) return false;
  return Boolean(readKept(keep, now)?.handedTo);
}

/** Starts child mode. Replacing the child drops everything held for the previous one. */
export function setActiveChild(child: ActiveChild) {
  if (current.status !== "signed-in") return;
  update({ ...current, activeChild: child, handedTo: child.id });
}

/** Leaves child mode (X05). The device stays in the child's hands. */
export function clearActiveChild() {
  // A child signed in with a QR has no parent session to go back to: leaving ends the session.
  if (current.status === "signed-in" && current.childLogin) {
    update(SIGNED_OUT);
    return;
  }
  if (current.status !== "signed-in" || !current.activeChild) return;
  update({ ...current, activeChild: undefined, handedTo: current.activeChild.id });
}

/** The current session; the component re-renders when it changes. */
export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession, getSession);
}
