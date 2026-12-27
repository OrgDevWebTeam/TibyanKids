import { describe, expect, it } from "vitest";
import { type ApiError } from "@/shared/api/client";
import { toGoogleLogin } from "./google-account";

const failure = (error: ApiError) => toGoogleLogin({ ok: false, error });

describe("toGoogleLogin", () => {
  it("signs in the account behind the Google account", () => {
    const user = { id: "u1", name: "Amina", role: "parent" as const, email: "amina@example.test" };
    expect(toGoogleLogin({ ok: true, data: { token: "t", user } })).toEqual({
      kind: "signed-in",
      email: "amina@example.test",
      signedIn: {
        token: "t",
        account: { userId: "u1", roles: ["parent"], familyId: null },
        name: "Amina",
      },
    });
  });

  it("gives the Google name and email of a new parent", () => {
    const profile = { name: "Amina", email: "amina@example.test" };
    const error = { kind: "not-found", status: 404, code: "no_account" } as const;
    expect(failure({ ...error, body: { profile } })).toEqual({ kind: "new", profile });
    expect(failure(error)).toEqual({ kind: "problem", problem: "failed" });
  });

  it("names each problem", () => {
    const problemOf = (error: ApiError) => {
      const result = failure(error);
      return result.kind === "problem" ? result.problem : undefined;
    };
    expect(problemOf({ kind: "conflict", code: "use_password" })).toBe("usePassword");
    expect(problemOf({ kind: "forbidden", code: "google_refused" })).toBe("refused");
    expect(problemOf({ kind: "forbidden", code: "account_suspended" })).toBe("suspended");
    expect(problemOf({ kind: "forbidden", code: "account_deactivated" })).toBe("deactivated");
    expect(problemOf({ kind: "unauthorized", code: "google_token_invalid" })).toBe("expired");
    expect(problemOf({ kind: "server", code: "google_off" })).toBe("unavailable");
    expect(problemOf({ kind: "rate-limited" })).toBe("tooManyTries");
    expect(problemOf({ kind: "network" })).toBe("failed");
  });
});
