import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearActiveChild,
  getSession,
  handTo,
  isReturningDevice,
  restoreSession,
  setActiveChild,
  signIn,
  signInAsChild,
  signOut,
  takeBack,
  tokenExpiry,
  updateSession,
  wasHandedMeanwhile,
} from "./session-store";

const account = { userId: "u1", roles: ["parent" as const], familyId: "f1" };

afterEach(() => signOut());

describe("session store", () => {
  it("starts signed out", () => {
    expect(getSession()).toEqual({ status: "signed-out" });
  });

  it("holds the token and account after sign-in", () => {
    signIn("token", account);
    expect(getSession()).toEqual({ status: "signed-in", token: "token", account });
  });

  it("replaces the active child when another child is chosen", () => {
    signIn("token", account);
    setActiveChild({ id: "c1", displayName: "Child One" });
    setActiveChild({ id: "c2", displayName: "Child Two" });
    expect(getSession()).toMatchObject({ activeChild: { id: "c2" } });
  });

  it("leaves child mode without signing out (X05), still in the child's hands", () => {
    signIn("token", account);
    setActiveChild({ id: "c1", displayName: "Child One" });
    clearActiveChild();
    expect(getSession()).toEqual({
      status: "signed-in",
      token: "token",
      account,
      handedTo: "c1",
    });
  });

  it("is in the child's hands from the PIN page until the parent gate accepts", () => {
    signIn("token", account, "Amina", "amina@example.com");
    const parents = getSession();
    handTo("c1");
    expect(getSession()).toEqual({ ...parents, handedTo: "c1" });
    setActiveChild({ id: "c1", displayName: "Child One" });
    updateSession({ name: "Amina H" });
    expect(getSession()).toMatchObject({ activeChild: { id: "c1" }, handedTo: "c1" });
    takeBack();
    expect(getSession()).toEqual({ ...parents, name: "Amina H" });
  });

  it("follows the child whose PIN page was opened last", () => {
    signIn("token", account);
    handTo("c1");
    handTo("c2");
    expect(getSession()).toMatchObject({ handedTo: "c2" });
  });

  it("is the parent's again after signing in", () => {
    signIn("token", account);
    handTo("c1");
    signIn("token", account);
    expect(getSession()).toEqual({ status: "signed-in", token: "token", account });
  });

  it("stays signed out when the device changes hands", () => {
    handTo("c1");
    takeBack();
    expect(getSession()).toEqual({ status: "signed-out" });
  });

  it("ignores a child while signed out", () => {
    setActiveChild({ id: "c1", displayName: "Child One" });
    expect(getSession()).toEqual({ status: "signed-out" });
  });

  it("forgets the child on sign-out", () => {
    signIn("token", account);
    setActiveChild({ id: "c1", displayName: "Child One" });
    signOut();
    expect(getSession()).toEqual({ status: "signed-out" });
  });

  it("keeps the session with the new token and name after an account change", () => {
    signIn("old", account, "Amina", "amina@example.com");
    setActiveChild({ id: "c1", displayName: "Child One" });
    updateSession({ token: "new", name: "Amina H" });
    expect(getSession()).toMatchObject({
      token: "new",
      name: "Amina H",
      email: "amina@example.com",
      activeChild: { id: "c1" },
    });
  });

  it("does not sign in when the account changes after signing out", () => {
    updateSession({ token: "new" });
    expect(getSession()).toEqual({ status: "signed-out" });
  });

  it("starts a child's own session from the QR, in child mode at once", () => {
    signInAsChild("child-token", { id: "c1", displayName: "Child One" }, "2026-12-13T11:00:00Z");
    expect(getSession()).toMatchObject({
      status: "signed-in",
      token: "child-token",
      activeChild: { id: "c1" },
      childLogin: { expiresAt: "2026-12-13T11:00:00Z" },
    });
  });

  it("signs a QR child out when they leave child mode: there is no parent behind them", () => {
    signInAsChild("child-token", { id: "c1", displayName: "Child One" }, "2026-12-13T11:00:00Z");
    clearActiveChild();
    expect(getSession()).toEqual({ status: "signed-out" });
  });
});

/** A JWT the store can read: only its payload matters here. */
const jwt = (exp: number) => `h.${btoa(JSON.stringify({ userId: "u1", exp }))}.s`;
const NOW = Date.parse("2026-12-13T09:00:00Z");
const LATER = Math.floor(NOW / 1000) + 3600;

// Tests run in Node, which has no web storage: in-memory stand-ins with the same methods.
function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

describe("a session kept after a reload", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the session on this device with Remember me, and comes back with it", () => {
    signIn(jwt(LATER), account, "Amina");
    expect(sessionStorage.getItem("tibyan.session.v1")).toBeNull();
    expect(restoreSession(NOW)).toMatchObject({ status: "signed-in", name: "Amina" });
  });

  it("keeps it in this tab only without Remember me", () => {
    signIn(jwt(LATER), account, "Amina", undefined, { remember: false });
    expect(localStorage.getItem("tibyan.session.v1")).toBeNull();
    expect(restoreSession(NOW)).toMatchObject({ status: "signed-in" });
  });

  it("keeps the child mode, so a reload stays in the child's world", () => {
    signIn(jwt(LATER), account);
    setActiveChild({ id: "c1", displayName: "Child One" });
    expect(restoreSession(NOW)).toMatchObject({ activeChild: { id: "c1" } });
  });

  it("keeps whose hands the device is in after Log Out, and after the parent gate", () => {
    signIn(jwt(LATER), account);
    setActiveChild({ id: "c1", displayName: "Child One" });
    clearActiveChild();
    expect(restoreSession(NOW)).toMatchObject({ handedTo: "c1" });
    takeBack();
    expect(restoreSession(NOW)).not.toHaveProperty("handedTo");
  });

  it.each([true, false])("notices that another page handed it over (remember: %s)", (remember) => {
    signIn(jwt(LATER), account, undefined, undefined, { remember });
    expect(wasHandedMeanwhile(NOW)).toBe(false);
    const store = remember ? localStorage : sessionStorage;
    store.setItem("tibyan.session.v1", JSON.stringify({ ...getSession(), handedTo: "c1" }));
    expect(wasHandedMeanwhile(NOW)).toBe(true);
    restoreSession(NOW);
    expect(wasHandedMeanwhile(NOW)).toBe(false);
  });

  it("drops a token that ran out", () => {
    signIn(jwt(Math.floor(NOW / 1000) - 1), account);
    expect(restoreSession(NOW)).toEqual({ status: "signed-out" });
    expect(localStorage.getItem("tibyan.session.v1")).toBeNull();
  });

  it("drops a QR child's session after its hour", () => {
    signInAsChild(jwt(LATER), { id: "c1", displayName: "Child One" }, "2026-12-13T08:59:00Z");
    expect(restoreSession(NOW)).toEqual({ status: "signed-out" });
  });

  it("forgets the session on sign-out, but remembers that this device signed in", () => {
    signIn(jwt(LATER), account);
    signOut();
    expect(restoreSession(NOW)).toEqual({ status: "signed-out" });
    expect(isReturningDevice()).toBe(true);
  });

  it("does not count a QR child's device as a returning parent's", () => {
    signInAsChild(jwt(LATER), { id: "c1", displayName: "Child One" }, "2026-12-13T11:00:00Z");
    expect(isReturningDevice()).toBe(false);
  });

  it("drops what is not a session", () => {
    localStorage.setItem("tibyan.session.v1", "{not json");
    expect(restoreSession(NOW)).toEqual({ status: "signed-out" });
    expect(localStorage.getItem("tibyan.session.v1")).toBeNull();
  });

  it("reads the expiry of a token", () => {
    expect(tokenExpiry(jwt(LATER))).toBe(LATER * 1000);
    expect(tokenExpiry("not-a-jwt")).toBeUndefined();
  });
});
