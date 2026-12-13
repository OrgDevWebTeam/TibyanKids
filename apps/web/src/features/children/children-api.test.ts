import { afterEach, describe, expect, it, vi } from "vitest";
import { type ApiError } from "@/lib/api/client";
import {
  deleteChild,
  deleteChildPhoto,
  getChildPhoto,
  listChildDetails,
  saveChildPhoto,
  toPinCheck,
} from "./children-api";

const failure = (error: ApiError) => ({ ok: false as const, error });

describe("toPinCheck", () => {
  it("accepts a correct PIN", () => {
    expect(toPinCheck({ ok: true, data: { ok: true } })).toBe("accepted");
  });

  it("reads a wrong PIN as the API sends it (400, invalid_pin)", () => {
    expect(toPinCheck(failure({ kind: "invalid", status: 400, code: "invalid_pin" }))).toBe(
      "wrong-pin",
    );
  });

  it("tells a wrong PIN apart from an expired session", () => {
    expect(toPinCheck(failure({ kind: "unauthorized", status: 401, code: "invalid_pin" }))).toBe(
      "wrong-pin",
    );
    expect(toPinCheck(failure({ kind: "unauthorized", status: 401 }))).toBe("failed");
  });

  it("reports a locked profile", () => {
    expect(toPinCheck(failure({ kind: "locked", status: 423, code: "pin_locked" }))).toBe("locked");
  });

  it("reports a profile without a PIN", () => {
    expect(toPinCheck(failure({ kind: "conflict", status: 409, code: "pin_not_set" }))).toBe(
      "no-pin",
    );
  });

  it("treats anything else as a failure to retry", () => {
    expect(toPinCheck(failure({ kind: "network" }))).toBe("failed");
    expect(toPinCheck(failure({ kind: "not-found", status: 404 }))).toBe("failed");
  });
});

describe("deleting a child and their photo", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function answer(response: Response) {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("deletes a child with their own name, as the API asks", async () => {
    const fetchMock = answer(Response.json({ status: "success" }));
    expect(await deleteChild("t", { id: "c 1", name: " Layla " })).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/children/c%201");
    expect(init?.method).toBe("DELETE");
    expect(init?.body).toBe(JSON.stringify({ confirmName: "Layla" }));
  });

  it("says when a child could not be deleted", async () => {
    answer(Response.json({}, { status: 503 }));
    const result = await deleteChild("t", { id: "c1", name: "Layla" });
    expect(result).toMatchObject({ ok: false, error: { kind: "server" } });
  });

  it("reads a photo, and no photo (404) as none", async () => {
    answer(new Response("webp", { headers: { "Content-Type": "image/webp" } }));
    const photo = await getChildPhoto("t", "c1");
    expect(photo.ok && (await photo.data?.text())).toBe("webp");

    answer(Response.json({}, { status: 404 }));
    expect(await getChildPhoto("t", "c1")).toEqual({ ok: true, data: null });

    answer(Response.json({}, { status: 500 }));
    expect(await getChildPhoto("t", "c1")).toMatchObject({ ok: false });
  });

  it("sends a photo as the form's `photo` file", async () => {
    const fetchMock = answer(Response.json({ status: "success" }));
    const photo = new Blob(["png"], { type: "image/png" });
    expect(await saveChildPhoto("t", "c1", photo)).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/children/c1/photo");
    expect(init?.method).toBe("PUT");
    expect((init?.body as FormData).get("photo")).toBeInstanceOf(Blob);
  });

  it("removes a photo", async () => {
    const fetchMock = answer(new Response(null, { status: 204 }));
    expect(await deleteChildPhoto("t", "c1")).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/children/c1/photo");
    expect(init?.method).toBe("DELETE");

    answer(Response.json({}, { status: 500 }));
    expect(await deleteChildPhoto("t", "c1")).toMatchObject({ ok: false });
  });
});

describe("the child's avatar (#168)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const apiChild = (extra: object) => ({
    id: "c1",
    name: "Layla",
    dateOfBirth: "2019-05-01T00:00:00.000Z",
    status: "active",
    ...extra,
  });

  it("reads the avatar and whether there is a photo", async () => {
    const children = [apiChild({ avatarId: "girl-38", hasPhoto: false })];
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(Response.json({ children })));
    const result = await listChildDetails("t");
    expect(result.ok && result.data[0]).toMatchObject({ avatarId: "girl-38", hasPhoto: false });
  });

  it("shows the initial for an avatar the app does not know, or none", async () => {
    const children = [apiChild({ avatarId: "girl-99" }), apiChild({ id: "c2" })];
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(Response.json({ children })));
    const result = await listChildDetails("t");
    expect(result.ok && result.data.map((child) => child.avatarId)).toEqual([null, null]);
    expect(result.ok && "hasPhoto" in result.data[1]!).toBe(false);
  });
});
