import { afterEach, describe, expect, it, vi } from "vitest";
import { apiDownload, apiRequest, errorKind, setUnauthorizedHandler } from "./client";

function respond(status: number, body?: unknown) {
  const response = new Response(body === undefined ? null : JSON.stringify(body), { status });
  return vi.fn().mockResolvedValue(response);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("errorKind", () => {
  it.each([
    [400, "invalid"],
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not-found"],
    [409, "conflict"],
    [423, "locked"],
    [429, "rate-limited"],
    [500, "server"],
    [503, "server"],
    [418, "invalid"],
  ] as const)("maps %i to %s", (status, kind) => {
    expect(errorKind(status)).toBe(kind);
  });
});

describe("a token the API refuses", () => {
  afterEach(() => setUnauthorizedHandler(() => undefined));

  it("is handed to the session store when a request with it gets 401", async () => {
    const refused = vi.fn();
    setUnauthorizedHandler(refused);
    vi.stubGlobal("fetch", respond(401, { message: "Invalid or expired token" }));
    const result = await apiRequest("/v1/children", { token: "old-token" });
    expect(result).toMatchObject({ ok: false, error: { kind: "unauthorized" } });
    expect(refused).toHaveBeenCalledWith("old-token");
  });

  it("is not involved in a wrong password at login, which sends no token", async () => {
    const refused = vi.fn();
    setUnauthorizedHandler(refused);
    vi.stubGlobal("fetch", respond(401, { message: "Invalid email or password" }));
    await apiRequest("/v1/auth/login", { method: "POST", body: {} });
    expect(refused).not.toHaveBeenCalled();
  });

  it("is not involved in other refusals", async () => {
    const refused = vi.fn();
    setUnauthorizedHandler(refused);
    vi.stubGlobal("fetch", respond(403, {}));
    await apiRequest("/v1/children", { token: "token" });
    expect(refused).not.toHaveBeenCalled();
  });
});

describe("apiRequest", () => {
  it("sends the bearer token and returns the JSON body", async () => {
    const fetchMock = respond(200, { children: [] });
    vi.stubGlobal("fetch", fetchMock);

    const result = await apiRequest("/v1/children", { token: "test-token" });

    expect(result).toEqual({ ok: true, data: { children: [] } });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/v1/children");
    const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
    expect(init.headers).toEqual({
      Authorization: "Bearer test-token",
      "X-Time-Zone": timeZone,
    });
  });

  it("sends no Authorization header without a token, for login and register", async () => {
    const fetchMock = respond(200, { token: "t" });
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/api/v1/auth/login", { method: "POST", body: { email: "a@b.test" } });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
  });

  it("sends a JSON body on POST", async () => {
    const fetchMock = respond(201, { child: { id: "c1" } });
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/v1/children", { method: "POST", token: "t", body: { displayName: "A" } });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"displayName":"A"}');
    expect(init.headers).toMatchObject({ "Content-Type": "application/json" });
  });

  it("sends a form as it is, so the browser sets its multipart content type", async () => {
    const fetchMock = respond(201, { attempt: { _id: "a1" } });
    vi.stubGlobal("fetch", fetchMock);
    const form = new FormData();
    form.set("surah", "1");

    await apiRequest("/v1/children/c1/recitation-attempts", {
      method: "POST",
      token: "t",
      body: form,
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBe(form);
    expect(init.headers).not.toHaveProperty("Content-Type");
  });

  it("accepts 204 No Content", async () => {
    vi.stubGlobal("fetch", respond(204));
    expect(await apiRequest("/v1/children/c1/pin", { method: "POST", token: "t" })).toEqual({
      ok: true,
      data: undefined,
    });
  });

  it("keeps the API error code and the rest of its answer", async () => {
    vi.stubGlobal("fetch", respond(401, { error: "invalid_pin" }));
    expect(await apiRequest("/v1/x", { token: "t" })).toEqual({
      ok: false,
      error: {
        kind: "unauthorized",
        status: 401,
        code: "invalid_pin",
        body: { error: "invalid_pin" },
      },
    });

    vi.stubGlobal(
      "fetch",
      respond(400, { status: "fail", message: "Wrong code", attemptsLeft: 3 }),
    );
    expect(await apiRequest("/v1/x", { token: "t" })).toEqual({
      ok: false,
      error: {
        kind: "invalid",
        status: 400,
        body: { status: "fail", message: "Wrong code", attemptsLeft: 3 },
      },
    });
  });

  it("reports a network failure without throwing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await apiRequest("/v1/x", { token: "t" })).toEqual({
      ok: false,
      error: { kind: "network" },
    });
  });
});

describe("apiDownload", () => {
  it("returns the file and its headers, with the bearer token sent", async () => {
    const response = new Response("a,b\r\n", {
      status: 200,
      headers: { "X-Export-Truncated": "false" },
    });
    const fetchMock = vi.fn().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetchMock);

    const result = await apiDownload("/v1/export", "t");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await result.data.blob.text()).toBe("a,b\r\n");
    expect(result.data.headers.get("X-Export-Truncated")).toBe("false");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toEqual({ Authorization: "Bearer t" });
  });

  it("reports a refusal and a network failure as errors", async () => {
    vi.stubGlobal("fetch", respond(403, { message: "Forbidden" }));
    expect(await apiDownload("/v1/export", "t")).toEqual({
      ok: false,
      error: { kind: "forbidden", status: 403 },
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await apiDownload("/v1/export", "t")).toEqual({ ok: false, error: { kind: "network" } });
  });
});
