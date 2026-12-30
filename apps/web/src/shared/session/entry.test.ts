import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entryPage, homePage } from "./entry";
import {
  clearActiveChild,
  getSession,
  handTo,
  setActiveChild,
  signIn,
  signOut,
  takeBack,
} from "./session-store";

const parent = { userId: "u1", roles: ["parent" as const], familyId: "f1" };
const teacher = { userId: "u2", roles: ["teacher" as const], familyId: null };

// Tests run in Node, which has no web storage: in-memory stand-ins with the same methods.
function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("sessionStorage", memoryStorage());
});
afterEach(() => {
  signOut();
  vi.unstubAllGlobals();
});

describe("entryPage", () => {
  it("opens the landing page on a device nobody signed in on", () => {
    expect(entryPage()).toBe("");
  });

  it("opens the home of a session kept on this device", () => {
    signIn("t", parent);
    expect(entryPage()).toBe("dashboard");
    setActiveChild({ id: "c1", displayName: "Child One" });
    expect(entryPage()).toBe("today");
    signIn("t", teacher);
    expect(entryPage()).toBe("teacher");
  });

  it("opens the child's PIN page until the parent gate accepts", () => {
    signIn("t", parent);
    handTo("c1");
    expect(entryPage()).toBe("child-pin");
    setActiveChild({ id: "c1", displayName: "Child One" });
    clearActiveChild();
    expect(entryPage()).toBe("child-pin");
    takeBack();
    expect(entryPage()).toBe("dashboard");
  });

  it("opens the sign-in page after signing out on this device", () => {
    signIn("t", parent);
    signOut();
    expect(entryPage()).toBe("sign-in");
  });
});

describe("homePage", () => {
  it("is the landing page without a session, even on a device signed in on before", () => {
    signIn("t", parent);
    signOut();
    expect(homePage(getSession())).toBe("");
  });

  it("is the signed-in account's home", () => {
    signIn("t", parent);
    expect(homePage(getSession())).toBe("dashboard");
    setActiveChild({ id: "c1", displayName: "Child One" });
    expect(homePage(getSession())).toBe("today");
    signIn("t", teacher);
    expect(homePage(getSession())).toBe("teacher");
  });
});
