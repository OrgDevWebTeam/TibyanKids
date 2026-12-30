import { describe, expect, it } from "vitest";
import { type ApiError } from "@/shared/api/client";
import {
  toEmailChange,
  toEmailCodeCheck,
  toEmailCodeResend,
  toPasswordReset,
  toResetCodeRequest,
  unverifiedAccount,
} from "./account";

const failure = (error: ApiError) => ({ ok: false as const, error });
const refused = (body: Record<string, unknown>) =>
  failure({ kind: "invalid", status: 400, body: { status: "fail", ...body } });

describe("unverifiedAccount", () => {
  const body = {
    status: "fail",
    error: "email_not_verified",
    token: "t",
    user: { id: "u1", name: "Amina", role: "parent" },
  };

  it("gives the account of a log in that waits for the emailed code", () => {
    const result = failure({ kind: "forbidden", status: 403, code: body.error, body });
    expect(unverifiedAccount(result)).toEqual({
      token: "t",
      account: { userId: "u1", roles: ["parent"], familyId: null },
      name: "Amina",
    });
  });

  it("gives nothing for any other answer", () => {
    expect(unverifiedAccount(failure({ kind: "unauthorized", status: 401 }))).toBeUndefined();
    expect(unverifiedAccount(failure({ kind: "forbidden", status: 403, body }))).toBeUndefined();
    expect(unverifiedAccount({ ok: true, data: body })).toBeUndefined();
  });
});

describe("toEmailCodeCheck", () => {
  it("reports a matching code, and an email verified already", () => {
    expect(toEmailCodeCheck({ ok: true, data: {} })).toBe("verified");
    expect(toEmailCodeCheck(failure({ kind: "conflict", status: 409 }))).toBe("verified");
  });

  it("tells a wrong code with tries left from the last wrong one", () => {
    expect(toEmailCodeCheck(refused({ message: "Wrong code", attemptsLeft: 3 }))).toBe("wrong");
    expect(
      toEmailCodeCheck(
        refused({ message: "Too many wrong codes. Ask for a new one", attemptsLeft: 0 }),
      ),
    ).toBe("locked");
  });

  it("knows a code refused before it is checked", () => {
    expect(toEmailCodeCheck(refused({ message: "Too many wrong codes. Ask for a new one" }))).toBe(
      "locked",
    );
    expect(toEmailCodeCheck(refused({ message: "This code has expired. Ask for a new one" }))).toBe(
      "expired",
    );
    expect(
      toEmailCodeCheck(
        refused({ message: "There is no code for this account. Ask for a new one" }),
      ),
    ).toBe("expired");
  });

  it("knows too many requests", () => {
    expect(toEmailCodeCheck(failure({ kind: "rate-limited", status: 429 }))).toBe("rate-limited");
  });

  it("lets the parent try again after anything else", () => {
    expect(toEmailCodeCheck(failure({ kind: "network" }))).toBe("failed");
    expect(toEmailCodeCheck(failure({ kind: "server", status: 500 }))).toBe("failed");
  });
});

describe("toEmailCodeResend", () => {
  it("reports a new code on its way", () => {
    expect(toEmailCodeResend({ ok: true, data: {} })).toBe("sent");
  });

  it("knows an email that is verified already", () => {
    expect(toEmailCodeResend(failure({ kind: "conflict", status: 409 }))).toBe("verified");
  });

  it("tells too many requests from an email that could not be sent", () => {
    expect(toEmailCodeResend(failure({ kind: "rate-limited", status: 429 }))).toBe("rate-limited");
    expect(toEmailCodeResend(failure({ kind: "server", status: 503 }))).toBe("unsent");
  });

  it("treats anything else as a failure", () => {
    expect(toEmailCodeResend(failure({ kind: "server", status: 500 }))).toBe("failed");
    expect(toEmailCodeResend(failure({ kind: "network" }))).toBe("failed");
  });
});

describe("toEmailChange", () => {
  it("reports a changed email, with or without its new code", () => {
    expect(toEmailChange({ ok: true, data: {} })).toBe("changed");
    expect(toEmailChange(failure({ kind: "server", status: 503 }))).toBe("changed-unsent");
  });

  it("knows an address another account uses", () => {
    expect(toEmailChange(failure({ kind: "conflict", status: 409 }))).toBe("taken");
  });

  it("knows too many changes", () => {
    expect(toEmailChange(failure({ kind: "rate-limited", status: 429 }))).toBe("rate-limited");
  });

  it("treats anything else as a failure", () => {
    expect(toEmailChange(failure({ kind: "invalid", status: 400 }))).toBe("failed");
    expect(toEmailChange(failure({ kind: "network" }))).toBe("failed");
  });
});

describe("toResetCodeRequest", () => {
  it("takes the request, whether or not the email has an account", () => {
    expect(
      toResetCodeRequest({ ok: true, data: { message: "If this email has an account…" } }),
    ).toBe("sent");
  });

  it("knows too many requests", () => {
    expect(toResetCodeRequest(failure({ kind: "rate-limited", status: 429 }))).toBe("rate-limited");
  });

  it("treats anything else as a failure", () => {
    expect(toResetCodeRequest(failure({ kind: "invalid", status: 400 }))).toBe("failed");
    expect(toResetCodeRequest(failure({ kind: "network" }))).toBe("failed");
  });
});

describe("toPasswordReset", () => {
  it("reports a changed password", () => {
    expect(toPasswordReset({ ok: true, data: {} })).toBe("changed");
  });

  it("refuses a wrong, expired or used code, which all get the same answer", () => {
    const answer = refused({
      message: "This code is wrong or has expired. Check it or ask for a new one",
    });
    expect(toPasswordReset(answer)).toBe("refused");
  });

  it("does not take a field error for a refused code", () => {
    const answer = refused({ message: "Invalid input", errors: [{ field: "newPassword" }] });
    expect(toPasswordReset(answer)).toBe("failed");
  });

  it("knows too many requests, and lets the parent try again after anything else", () => {
    expect(toPasswordReset(failure({ kind: "rate-limited", status: 429 }))).toBe("rate-limited");
    expect(toPasswordReset(failure({ kind: "server", status: 500 }))).toBe("failed");
    expect(toPasswordReset(failure({ kind: "network" }))).toBe("failed");
  });
});
