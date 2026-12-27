import { type ApiError, type ApiResult, apiRequest } from "@/shared/api/client";
import { type Account } from "./session-store";

/** The user as the API's register and login return it. */
type ApiUser = { id: string; name?: string; role: Account["roles"][number] };

/** What register and login answer: a bearer token and the user it belongs to. */
export type AuthResponse = { token: string; user: ApiUser; family?: { id: string } };

/** A token, the account it signs in, and the parent's name to greet them with. */
export type SignedInAccount = { token: string; account: Account; name?: string };

/** The API's answer as the session keeps it. */
export function toSignedIn({ token, user, family }: AuthResponse): SignedInAccount {
  return {
    token,
    account: { userId: user.id, roles: [user.role], familyId: family?.id ?? null },
    name: user.name,
  };
}

/** The password of an admin was right, and a code went to their email (docs/contracts/admin-two-step.md). */
export type TwoStep = {
  /** Proves the right password with the code. Never shown, and never kept on the device. */
  challenge: string;
  /** Most of it is hidden. */
  email: string;
  minutes: number;
  /** false: a test address on a developer's computer, whose code is only printed by the server. */
  sent: boolean;
};

/** Signs a person in with email and password (POST /api/v1/auth/login), or asks an admin for a code. */
export async function logIn(
  email: string,
  password: string,
): Promise<ApiResult<SignedInAccount | { twoStep: TwoStep }>> {
  const result = await apiRequest<AuthResponse | { twoStep: TwoStep }>("/api/v1/auth/login", {
    method: "POST",
    body: { email, password },
  });
  if (!result.ok) return result;
  const { data } = result;
  return { ok: true, data: "twoStep" in data ? { twoStep: data.twoStep } : toSignedIn(data) };
}

/** The number of digits in an admin's sign-in code. */
export const ADMIN_CODE_LENGTH = 6;

/**
 * Why a code did not sign the admin in: wrong with tries left, used up or too old, the sign-in itself is
 * over, too many requests, the email could not be sent, or a failure worth trying again.
 */
export type AdminCodeProblem = "wrong" | "expired" | "again" | "rate-limited" | "unsent" | "failed";

export function toAdminCodeProblem({ kind, code }: ApiError): AdminCodeProblem {
  if (code === "wrong_code") return "wrong";
  if (code === "code_expired") return "expired";
  if (code === "sign_in_again") return "again";
  if (code === "code_not_sent") return "unsent";
  return kind === "rate-limited" ? "rate-limited" : "failed";
}

/** The second step of an admin's sign-in (POST /auth/login/verify). */
export async function checkAdminCode(
  challenge: string,
  code: string,
): Promise<SignedInAccount | AdminCodeProblem> {
  const result = await apiRequest<AuthResponse>("/api/v1/auth/login/verify", {
    method: "POST",
    body: { challenge, code },
  });
  return result.ok ? toSignedIn(result.data) : toAdminCodeProblem(result.error);
}

/** Emails the admin another code (POST /auth/login/resend). undefined: it is on its way. */
export async function resendAdminCode(challenge: string): Promise<AdminCodeProblem | undefined> {
  const result = await apiRequest<unknown>("/api/v1/auth/login/resend", {
    method: "POST",
    body: { challenge },
  });
  return result.ok ? undefined : toAdminCodeProblem(result.error);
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

/**
 * Which of an admin's two ways to close an account refused a sign-in that was otherwise right
 * (403 `account_suspended` or `account_deactivated`), as a dictionary key under `auth.closed`.
 */
export type ClosedAccount = "suspended" | "deactivated";

export function closedAccount(code: string | undefined): ClosedAccount | undefined {
  if (code === "account_suspended") return "suspended";
  return code === "account_deactivated" ? "deactivated" : undefined;
}

/** What a new parent sends to register. */
export type NewParent = {
  name: string;
  email: string;
  password: string;
  /** The version of the terms and privacy policy the parent accepted. The API requires it. */
  policyVersion: string;
  /** The parent consented to their children's data and voice recordings. */
  childConsent: true;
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
 * the code could not be sent, the address belongs to another account, too many changes, or a
 * failure to retry.
 */
export type EmailChange = "changed" | "changed-unsent" | "taken" | "rate-limited" | "failed";

export function toEmailChange(result: ApiResult<unknown>): EmailChange {
  if (result.ok) return "changed";
  if (result.error.status === 503) return "changed-unsent";
  if (result.error.kind === "rate-limited") return "rate-limited";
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

/** The number of digits in the code emailed for a forgotten password (docs/contracts/forgot-password.md). */
export const RESET_CODE_LENGTH = 6;

/**
 * What asking for a reset code did. The API answers the same whether or not the email has an
 * account, so "sent" only means the request was taken.
 */
export type ResetCodeRequest = "sent" | "rate-limited" | "failed";

export function toResetCodeRequest(result: ApiResult<unknown>): ResetCodeRequest {
  if (result.ok) return "sent";
  return result.error.kind === "rate-limited" ? "rate-limited" : "failed";
}

/** Emails a six-digit code to set a new password, if the email has an account (POST /auth/forgot-password). */
export async function requestPasswordReset(email: string): Promise<ResetCodeRequest> {
  const result = await apiRequest<unknown>("/api/v1/auth/forgot-password", {
    method: "POST",
    body: { email },
  });
  return toResetCodeRequest(result);
}

/**
 * What setting a new password did: changed, a refused code (wrong, expired, used or unknown all
 * get the same answer, on purpose), too many requests, or a failure worth trying again.
 */
export type PasswordReset = "changed" | "refused" | "rate-limited" | "failed";

export function toPasswordReset(result: ApiResult<unknown>): PasswordReset {
  if (result.ok) return "changed";
  if (result.error.kind === "rate-limited") return "rate-limited";
  // A 400 with `errors` is a field the form checks first (a bad email or a weak password).
  if (result.error.status === 400 && !result.error.body?.errors) return "refused";
  return "failed";
}

/**
 * Sets a new password with the emailed code (POST /auth/reset-password). No token comes back, and
 * every older session ends: the parent then logs in with the new password.
 */
export async function resetPassword(
  email: string,
  code: string,
  newPassword: string,
): Promise<PasswordReset> {
  const result = await apiRequest<unknown>("/api/v1/auth/reset-password", {
    method: "POST",
    body: { email, code, newPassword },
  });
  return toPasswordReset(result);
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
