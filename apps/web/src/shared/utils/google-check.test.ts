import { afterEach, describe, expect, it, vi } from "vitest";
import { checkWithGoogle } from "./family-account";

const answer = (status: number, body: object) =>
  vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

describe("checkWithGoogle", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends Google's token with the parent's login", async () => {
    const fetch = answer(200, { status: "success" });
    vi.stubGlobal("fetch", fetch);
    expect(await checkWithGoogle("parent-token", "google-token")).toBe("accepted");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/v1/families/me/confirm");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ credential: "google-token" }));
  });

  it.each([
    [403, "google_mismatch", "mismatch"],
    [403, "google_expired", "expired"],
    [429, undefined, "tooMany"],
    [503, "google_unavailable", "failed"],
  ])("a %i %s answer is %s", async (status, error, result) => {
    vi.stubGlobal("fetch", answer(status, { status: "fail", error }));
    expect(await checkWithGoogle("parent-token", "google-token")).toBe(result);
  });
});
