import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assignProblem,
  auditKind,
  createAssignment,
  endAssignment,
  exportAuditEvents,
  isObjectId,
  listAuditEvents,
  rangeFilter,
} from "./admin-api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("listAuditEvents", () => {
  it("sends the filters it has, the page and the limit", async () => {
    const page = { total: 0, page: 2, pages: 0, items: [] };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(page)));
    vi.stubGlobal("fetch", fetchMock);

    const result = await listAuditEvents("t", { action: "role.changed", result: undefined }, 2, 20);

    expect(result).toEqual({ ok: true, data: page });
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe("/api/v1/admin/audit-events?page=2&limit=20&action=role.changed");
  });
});

describe("exportAuditEvents", () => {
  it("reads the file name and whether the export was cut short", async () => {
    const response = new Response("createdAt,action\r\n", {
      headers: {
        "Content-Disposition": 'attachment; filename="audit-events-2026-12-09.csv"',
        "X-Export-Truncated": "true",
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetchMock);

    const result = await exportAuditEvents(
      "t",
      { result: "denied" },
      { format: "csv", reason: "incident", password: "example", confirmationId: "context" },
    );

    expect(result.ok && result.data.fileName).toBe("audit-events-2026-12-09.csv");
    expect(result.ok && result.data.truncated).toBe(true);
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe("/api/v1/admin/audit-events/export");
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
  });
});

describe("auditKind", () => {
  it.each([
    ["role.changed", "role"],
    ["user.suspended", "account"],
    ["child.data_accessed", "childData"],
    ["consent.withdrawn", "consent"],
    ["content.published", "content"],
    ["access.denied", "access"],
    ["teacher.assigned", "staff"],
  ])("puts %s under %s", (action, kind) => {
    expect(auditKind(action)).toBe(kind);
  });
});

describe("rangeFilter", () => {
  it("starts the last N days from now, and sets nothing for all time", () => {
    const now = new Date("2026-12-09T12:00:00.000Z");
    expect(rangeFilter("7", now)).toEqual({ from: "2026-12-02T12:00:00.000Z" });
    expect(rangeFilter("all", now)).toEqual({});
  });
});

describe("teacher assignments", () => {
  it("posts the two ids, and ends an assignment by its id", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ assignment: {} }))));
    vi.stubGlobal("fetch", fetchMock);

    await createAssignment("t", { teacherId: "a".repeat(24), childId: "b".repeat(24) });
    await endAssignment("t", "c".repeat(24));

    const [postUrl, post] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(postUrl).toBe("/api/v1/admin/teacher-assignments");
    expect(post.method).toBe("POST");
    expect(JSON.parse(String(post.body))).toEqual({
      teacherId: "a".repeat(24),
      childId: "b".repeat(24),
    });
    const [endUrl, end] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(endUrl).toBe(`/api/v1/admin/teacher-assignments/${"c".repeat(24)}/end`);
    expect(end.method).toBe("PATCH");
  });
});

describe("assignProblem", () => {
  it("tells a missing teacher from a missing child", () => {
    expect(
      assignProblem({ kind: "not-found", status: 404, body: { message: "Teacher not found" } }),
    ).toBe("teacher");
    expect(
      assignProblem({ kind: "not-found", status: 404, body: { message: "Child not found" } }),
    ).toBe("child");
  });

  it("tells the missing consent from a teacher who already has the child", () => {
    expect(
      assignProblem({
        kind: "conflict",
        status: 409,
        body: { message: "The child needs their parent's consent first" },
      }),
    ).toBe("consent");
    expect(
      assignProblem({
        kind: "conflict",
        status: 409,
        body: { message: "This teacher already has this child" },
      }),
    ).toBe("duplicate");
  });

  it("keeps the rest apart", () => {
    expect(assignProblem({ kind: "invalid", status: 400 })).toBe("invalid");
    expect(assignProblem({ kind: "network" })).toBe("other");
    expect(assignProblem({ kind: "server", status: 500 })).toBe("other");
  });
});

describe("isObjectId", () => {
  it("takes 24 hex characters only", () => {
    expect(isObjectId("64b7f0c2a1e4d93f8c2b7a10")).toBe(true);
    expect(isObjectId("64B7F0C2A1E4D93F8C2B7A10")).toBe(true);
    expect(isObjectId("64b7f0c2a1e4d93f8c2b7a1")).toBe(false);
    expect(isObjectId("lina.a@school.org")).toBe(false);
    expect(isObjectId("")).toBe(false);
  });
});
