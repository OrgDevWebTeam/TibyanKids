import { type ApiResult, apiRequest } from "@/lib/api/client";
import { type Account } from "./session-store";

/** The user as the API's register and login return it. */
type ApiUser = { id: string; name?: string; role: Account["roles"][number] };

/** What register and login answer: a bearer token and the user it belongs to. */
type AuthResponse = { token: string; user: ApiUser; family?: { id: string } };

/** A token, the account it signs in, and the parent's name to greet them with. */
export type SignedInAccount = { token: string; account: Account; name?: string };

function toSignedIn({ token, user, family }: AuthResponse): SignedInAccount {
  return {
    token,
    account: { userId: user.id, roles: [user.role], familyId: family?.id ?? null },
    name: user.name,
  };
}

/** Signs a parent in with email and password (POST /api/v1/auth/login). */
export async function logIn(email: string, password: string): Promise<ApiResult<SignedInAccount>> {
  const result = await apiRequest<AuthResponse>("/api/v1/auth/login", {
    method: "POST",
    body: { email, password },
  });
  return result.ok ? { ok: true, data: toSignedIn(result.data) } : result;
}

/**
 * The account behind a refused log in whose password was right but whose email is not verified yet
 * (403 `email_not_verified`). Its token only checks the emailed code, sends a new one or changes
 * the address, until the email is verified.
 */
export function unverifiedAccount(result: ApiResult<unknown>): SignedInAccount | undefined {
  if (result.ok || result.error.code !== "email_not_verified") return undefined;
  const { token, user } = (result.error.body ?? {}) as Partial<AuthResponse>;
  return token && user ? toSignedIn({ token, user }) : undefined;
}

/** What a new parent sends to register. */
export type NewParent = {
  name: string;
  email: string;
  password: string;
  /** The version of the terms and privacy policy the parent accepted. The API requires it. */
  policyVersion: string;
  /** Optional: a two-letter country code (ISO 3166-1), such as "JO". */
  country?: string;
};

/** The number of digits in the code emailed at sign-up (G04), as the API checks it. */
export const EMAIL_CODE_LENGTH = 4;

/**
 * What checking the emailed code did: verified (or verified already), a wrong code with tries
 * left, no tries left (5 wrong codes), an expired or missing code (it lasts 10 minutes), or a
 * failure worth trying again (no network, too many requests, a server error).
 */
export type EmailCodeCheck = "verified" | "wrong" | "locked" | "expired" | "failed";

export function toEmailCodeCheck(result: ApiResult<unknown>): EmailCodeCheck {
  if (result.ok) return "verified";
  const { status, body } = result.error;
  if (status === 409) return "verified";
  if (status !== 400) return "failed";
  // A wrong code says how many tries are left; a refused one (expired, none, too many) does not.
  const left = body?.attemptsLeft;
  if (typeof left === "number") return left > 0 ? "wrong" : "locked";
  return typeof body?.message === "string" && /too many/i.test(body.message) ? "locked" : "expired";
}

/** Checks the emailed code, with the unverified account's token (POST /auth/verify-email-code). */
export async function verifyEmailCode(token: string, code: string): Promise<EmailCodeCheck> {
  const result = await apiRequest<unknown>("/api/v1/auth/verify-email-code", {
    method: "POST",
    token,
    body: { code },
  });
  return toEmailCodeCheck(result);
}

/** What asking for a new code did: sent, or the email was verified already. */
export type EmailCodeResend = "sent" | "verified" | "failed";

export function toEmailCodeResend(result: ApiResult<unknown>): EmailCodeResend {
  if (result.ok) return "sent";
  return result.error.status === 409 ? "verified" : "failed";
}

/** Emails the unverified account a new code; the old one stops working (POST /auth/resend-verification). */
export async function resendEmailCode(token: string): Promise<EmailCodeResend> {
  const result = await apiRequest<unknown>("/api/v1/auth/resend-verification", {
    method: "POST",
    token,
  });
  return toEmailCodeResend(result);
}

/**
 * What changing the email before it is verified did: changed (a new code went to it), changed but
 * the code could not be sent, the address belongs to another account, or a failure to retry.
 */
export type EmailChange = "changed" | "changed-unsent" | "taken" | "failed";

export function toEmailChange(result: ApiResult<unknown>): EmailChange {
  if (result.ok) return "changed";
  if (result.error.status === 503) return "changed-unsent";
  // 409 is also the answer once the email is verified; the code screen is not shown then.
  return result.error.status === 409 ? "taken" : "failed";
}

/** Changes the new parent's email before it is verified (PATCH /api/v1/auth/email). */
export async function changeEmail(token: string, email: string): Promise<EmailChange> {
  const result = await apiRequest<unknown>("/api/v1/auth/email", {
    method: "PATCH",
    token,
    body: { email },
  });
  return toEmailChange(result);
}

/**
 * Creates a parent account and its family (POST /api/v1/auth/register). The API then emails a
 * four-digit code to verify the address; until then, the account cannot be used.
 */
export async function register(parent: NewParent): Promise<ApiResult<SignedInAccount>> {
  const result = await apiRequest<AuthResponse>("/api/v1/auth/register", {
    method: "POST",
    body: parent,
  });
  return result.ok ? { ok: true, data: toSignedIn(result.data) } : result;
}
