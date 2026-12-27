import { describe, expect, it } from "vitest";
import { type Area, areaRedirect, homeOf } from "./area-access";
import { type Session } from "./session-store";

const signedOut: Session = { status: "signed-out" };
const parent: Session = {
  status: "signed-in",
  token: "t",
  account: { userId: "u1", roles: ["parent"], familyId: "f1" },
};
const childMode: Session = { ...parent, activeChild: { id: "c1", displayName: "Child One" } };
const teacher: Session = {
  status: "signed-in",
  token: "t",
  account: { userId: "u2", roles: ["teacher"], familyId: null },
};
const admin: Session = {
  status: "signed-in",
  token: "t",
  account: { userId: "u3", roles: ["platform_admin"], familyId: null },
};

describe("areaRedirect", () => {
  it("isolates the reviewer console from family, teacher and platform accounts", () => {
    const reviewer: Session = {
      status: "signed-in",
      token: "t",
      account: { userId: "r", roles: ["reviewer"], familyId: null },
    };
    expect(homeOf(reviewer)).toBe("review");
    expect(areaRedirect("review", reviewer)).toBeNull();
    for (const area of ["admin", "teacher", "family", "child"] as const)
      expect(areaRedirect(area, reviewer)).toBe("review");
    for (const other of [admin, teacher, parent, signedOut])
      expect(areaRedirect("review", other)).not.toBeNull();
  });
  it.each<Area>(["family", "child"])("sends a signed-out visitor from %s to log in", (area) => {
    expect(areaRedirect(area, signedOut)).toBe("sign-in");
  });

  it("opens the family area after sign-in", () => {
    expect(areaRedirect("family", parent)).toBeNull();
  });

  it("opens the child area only with an active child", () => {
    expect(areaRedirect("child", parent)).toBe("dashboard");
    expect(areaRedirect("child", childMode)).toBeNull();
  });

  it("keeps the teacher's pages for teachers", () => {
    expect(areaRedirect("teacher", signedOut)).toBe("sign-in");
    expect(areaRedirect("teacher", parent)).toBe("dashboard");
    expect(areaRedirect("teacher", teacher)).toBeNull();
  });

  it.each<Area>(["family", "child"])("sends a teacher from %s to their own pages", (area) => {
    expect(areaRedirect(area, teacher)).toBe("teacher");
  });

  it("keeps the admin console for platform admins", () => {
    expect(areaRedirect("admin", signedOut)).toBe("sign-in");
    expect(areaRedirect("admin", parent)).toBe("dashboard");
    expect(areaRedirect("admin", teacher)).toBe("teacher");
    expect(areaRedirect("admin", admin)).toBeNull();
  });

  it.each<Area>(["family", "child", "teacher"])("sends an admin from %s to the console", (area) => {
    expect(areaRedirect(area, admin)).toBe("admin");
  });
});

describe("the content admin", () => {
  const contentAdmin: Session = {
    status: "signed-in",
    token: "t",
    account: { userId: "u4", roles: ["content_admin"], familyId: null },
  };

  it("opens the content workspace", () => {
    expect(homeOf(contentAdmin)).toBe("admin/content");
    expect(areaRedirect("content", contentAdmin)).toBeNull();
  });

  it.each<Area>(["family", "child", "teacher", "review", "admin"])(
    "is sent from %s to the content workspace",
    (area) => {
      expect(areaRedirect(area, contentAdmin)).toBe("admin/content");
    },
  );

  it("keeps the other roles out of the content workspace", () => {
    expect(areaRedirect("content", signedOut)).toBe("sign-in");
    expect(areaRedirect("content", admin)).toBe("admin");
    expect(areaRedirect("content", teacher)).toBe("teacher");
    expect(areaRedirect("content", parent)).toBe("dashboard");
  });
});

describe("homeOf", () => {
  it("opens each role's own pages, and the dashboard for a parent", () => {
    expect(homeOf(admin)).toBe("admin");
    expect(homeOf(teacher)).toBe("teacher");
    expect(homeOf(parent)).toBe("dashboard");
    expect(homeOf(signedOut)).toBe("dashboard");
  });
});

describe("a child signed in with the parent's QR", () => {
  const qrChild: Session = {
    status: "signed-in",
    token: "child-token",
    account: { userId: "c1", roles: [], familyId: null },
    activeChild: { id: "c1", displayName: "Child One" },
    childLogin: { expiresAt: "2026-12-13T11:00:00.000Z" },
  };

  it("opens the child area", () => {
    expect(areaRedirect("child", qrChild)).toBeNull();
  });

  it.each<Area>(["family", "teacher", "admin"])("is sent from %s to their day", (area) => {
    expect(areaRedirect(area, qrChild)).toBe("today");
  });
});
