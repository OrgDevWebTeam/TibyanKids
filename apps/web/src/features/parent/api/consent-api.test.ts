import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ConsentChild,
  type ConsentRecord,
  POLICY_VERSION,
  familyChoice,
  latestConsent,
  recordConsent,
  recordFamilyConsent,
} from "./consent-api";

const child = (id: string, status: ConsentChild["status"]): ConsentChild => ({ id, status });

/** Answers each POST with the status given for its child (201 when none is given). */
function api(statuses: Record<string, number> = {}) {
  return vi.fn((_url: string, init: RequestInit) => {
    const { childId } = JSON.parse(String(init.body)) as { childId: string };
    const status = statuses[childId] ?? 201;
    return Promise.resolve(new Response(JSON.stringify({ status: "x" }), { status }));
  });
}

const sent = (fetchMock: ReturnType<typeof api>) =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)) as Record<string, string>);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("recordConsent", () => {
  it("sends the decision with the policy version", async () => {
    const fetchMock = api();
    vi.stubGlobal("fetch", fetchMock);
    expect(await recordConsent("t", "a", "granted")).toEqual({ ok: true, data: undefined });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/consents");
    expect(sent(fetchMock)).toEqual([
      { childId: "a", status: "granted", policyVersion: POLICY_VERSION },
    ]);
  });

  it("counts a child already in that state as done (409)", async () => {
    vi.stubGlobal("fetch", api({ a: 409 }));
    expect((await recordConsent("t", "a", "withdrawn")).ok).toBe(true);
  });

  it("reports an email that is not verified (403)", async () => {
    vi.stubGlobal("fetch", api({ a: 403 }));
    const result = await recordConsent("t", "a", "granted");
    expect(result.ok ? undefined : result.error.kind).toBe("forbidden");
  });
});

describe("recordFamilyConsent", () => {
  const family = [
    child("a", "active"),
    child("b", "pending_consent"),
    child("c", "pending_consent"),
    child("d", "archived"),
  ];

  it("grants for the children still waiting only", async () => {
    const fetchMock = api();
    vi.stubGlobal("fetch", fetchMock);
    expect((await recordFamilyConsent("t", family, "granted")).ok).toBe(true);
    expect(sent(fetchMock).map((body) => [body.childId, body.status])).toEqual([
      ["b", "granted"],
      ["c", "granted"],
    ]);
  });

  it("withdraws for the children who have it only", async () => {
    const fetchMock = api();
    vi.stubGlobal("fetch", fetchMock);
    expect((await recordFamilyConsent("t", family, "withdrawn")).ok).toBe(true);
    expect(sent(fetchMock).map((body) => [body.childId, body.status])).toEqual([
      ["a", "withdrawn"],
    ]);
  });

  it("returns the first failure", async () => {
    vi.stubGlobal("fetch", api({ c: 500 }));
    const result = await recordFamilyConsent("t", family, "granted");
    expect(result.ok ? undefined : result.error.kind).toBe("server");
  });

  it("sends nothing when no child needs it", async () => {
    const fetchMock = api();
    vi.stubGlobal("fetch", fetchMock);
    expect((await recordFamilyConsent("t", [child("a", "active")], "granted")).ok).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("latestConsent", () => {
  it("reads the newest record, or nothing when there is none", async () => {
    const answer = (consents: unknown[]) =>
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ consents }), { status: 200 }));
    vi.stubGlobal(
      "fetch",
      answer([
        { status: "withdrawn", createdAt: "2026-12-03T10:00:00Z", policyVersion: "v1" },
        { status: "granted", createdAt: "2026-12-01T10:00:00Z", policyVersion: "v1" },
      ]),
    );
    expect(await latestConsent("t", "a")).toEqual({
      ok: true,
      data: { status: "withdrawn", at: "2026-12-03T10:00:00Z" },
    });
    vi.stubGlobal("fetch", answer([]));
    expect(await latestConsent("t", "a")).toEqual({ ok: true, data: undefined });
  });
});

describe("familyChoice", () => {
  const granted = (at: string): ConsentRecord => ({ status: "granted", at });
  const withdrawn: ConsentRecord = { status: "withdrawn", at: "2026-12-03T10:00:00Z" };

  it("is unanswered for a new family, with or without children", () => {
    expect(familyChoice([], new Map())).toEqual({ state: "unanswered" });
    expect(familyChoice([child("a", "pending_consent")], new Map())).toEqual({
      state: "unanswered",
    });
  });

  it("is accepted once a child has it, since the first consent, and asks for new children", () => {
    const choice = familyChoice(
      [child("a", "active"), child("b", "active"), child("c", "pending_consent")],
      new Map([
        ["a", granted("2026-12-02T09:00:00Z")],
        ["b", granted("2026-12-03T09:00:00Z")],
      ]),
    );
    expect(choice).toEqual({ state: "accepted", since: "2026-12-02T09:00:00Z", waiting: ["c"] });
  });

  it("is not accepted after a withdrawal, and asks for nobody", () => {
    expect(familyChoice([child("a", "pending_consent")], new Map([["a", withdrawn]]))).toEqual({
      state: "not-accepted",
    });
  });

  it("keeps the parent's answer until a child can hold it", () => {
    const acceptedNow = { acceptedNow: true };
    expect(familyChoice([], new Map(), acceptedNow)).toEqual({ state: "accepted", waiting: [] });
    // A child added after accepting, in a family that had none.
    expect(familyChoice([child("a", "pending_consent")], new Map(), acceptedNow)).toEqual({
      state: "accepted",
      waiting: ["a"],
    });
  });

  it("covers the children with the consent given at sign-up, until it is withdrawn", () => {
    const signUp = { signUpConsentAt: "2026-12-20T08:00:00Z" };
    const added = [child("a", "pending_consent")];
    expect(familyChoice([], new Map(), signUp)).toEqual({
      state: "accepted",
      since: "2026-12-20T08:00:00Z",
      waiting: [],
    });
    expect(familyChoice(added, new Map(), signUp)).toEqual({
      state: "accepted",
      since: "2026-12-20T08:00:00Z",
      waiting: ["a"],
    });
    expect(familyChoice(added, new Map([["a", withdrawn]]), signUp)).toEqual({
      state: "not-accepted",
    });
  });

  it("leaves archived children out", () => {
    expect(familyChoice([child("a", "archived")], new Map())).toEqual({ state: "unanswered" });
  });
});
