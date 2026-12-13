import { type Role } from "@tibyan/contracts/roles";
import { useSyncExternalStore } from "react";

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

// Memory only. Family devices are shared, so the token and the active child never go to
// localStorage, cookies or the URL; a reload signs out (UI spec, privacy rules).
let current: Session = SIGNED_OUT;
const listeners = new Set<() => void>();

function update(next: Session) {
  current = next;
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

/** Starts a session after sign-in. It replaces any previous session, active child included. */
export function signIn(token: string, account: Account, name?: string, email?: string) {
  update({ status: "signed-in", token, account, name, email });
}

/**
 * Starts a child's own session from the QR. The child is the active child from the start, and there
 * is no parent account behind it on this device.
 */
export function signInAsChild(token: string, child: ActiveChild, expiresAt: string) {
  update({
    status: "signed-in",
    token,
    account: { userId: child.id, roles: [], familyId: null },
    activeChild: child,
    childLogin: { expiresAt },
  });
}

/** Ends the session and forgets the token and the active child. */
export function signOut() {
  update(SIGNED_OUT);
}

/**
 * Keeps the session after the parent changes their account: the new token a password change
 * answers with (every older token stops working), or the name they saved.
 */
export function updateSession(changes: { token?: string; name?: string }) {
  if (current.status !== "signed-in") return;
  update({
    ...current,
    ...(changes.token ? { token: changes.token } : {}),
    ...(changes.name ? { name: changes.name } : {}),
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
