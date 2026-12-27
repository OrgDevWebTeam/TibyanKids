import { useCallback, useEffect, useState } from "react";
import { type Locale } from "@/shared/i18n/config";
import { type ApiError, type ApiResult, apiRequest } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { oncePerZone } from "./time-zone";

// The parent's own settings (docs/contracts/parent-settings.md): their details, the notification
// switches and the password. Both PATCH routes save only the fields sent and answer with the
// whole account.

/** The notification switches, in the order Parent profile lists them. */
export const NOTIFICATION_KEYS = [
  "dailyReminder",
  "weeklyReport",
  "teacherNotes",
  "productNews",
] as const;
export type NotificationKey = (typeof NOTIFICATION_KEYS)[number];
export type Notifications = Record<NotificationKey, boolean>;

export type FamilyAccount = {
  name: string;
  email: string;
  /** A two-letter code (ISO 3166-1), or null when the parent never gave one. */
  country: string | null;
  /** The site language saved on the family. */
  locale: Locale;
  /** Where the family reads its lesson times; null until it is saved (syncFamilyZone). */
  timeZone?: string | null;
  /** ISO time. */
  joinedAt: string;
  /** ISO time; null when the password is the one chosen at sign-up. */
  passwordChangedAt: string | null;
  /** Set when a Google account signs in to this one too. */
  googleLinked?: true;
  /** Set when the parent has no password to type: Google is their only way to confirm. */
  passwordUnset?: true;
  notifications: Notifications;
};

/** What PATCH /families/me can change. The email has its own routes, below. */
export type AccountChanges = {
  name?: string;
  country?: string;
  locale?: Locale;
  timeZone?: string;
};

/** What the edit form saves together. An empty country means none was chosen. */
export type AccountDraft = { name: string; country: string };

type AccountResponse = { account: FamilyAccount };

/** The answer to a password change: the token that replaces every older one. */
export type PasswordChanged = { token: string; passwordChangedAt: string };

/** GET /families/me. */
export async function getFamilyAccount(token: string): Promise<ApiResult<FamilyAccount>> {
  const result = await apiRequest<AccountResponse>("/api/v1/families/me", { token });
  return result.ok ? { ok: true, data: result.data.account } : result;
}

/** PATCH /families/me with only the fields that changed. */
export async function updateFamilyAccount(
  token: string,
  changes: AccountChanges,
): Promise<ApiResult<FamilyAccount>> {
  const result = await apiRequest<AccountResponse>("/api/v1/families/me", {
    method: "PATCH",
    token,
    body: changes,
  });
  return result.ok ? { ok: true, data: result.data.account } : result;
}

/**
 * Saves the device's time zone on the family when it is another one, so lesson times, emails and
 * notices are at the family's own hour. Lessons stay at the moment they were booked for.
 */
export const syncFamilyZone = oncePerZone(async (token, timeZone) => {
  const account = await getFamilyAccount(token);
  if (!account.ok) return false;
  if (account.data.timeZone === timeZone) return true;
  return (await updateFamilyAccount(token, { timeZone })).ok;
});

/** PATCH /families/me/notifications with the switches that changed. */
export async function updateNotifications(
  token: string,
  changes: Partial<Notifications>,
): Promise<ApiResult<FamilyAccount>> {
  const result = await apiRequest<AccountResponse>("/api/v1/families/me/notifications", {
    method: "PATCH",
    token,
    body: changes,
  });
  return result.ok ? { ok: true, data: result.data.account } : result;
}

/** PATCH /auth/password. The caller must keep the new token: the one it sent stops working. */
export async function changePassword(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<ApiResult<PasswordChanged>> {
  return apiRequest<PasswordChanged>("/api/v1/auth/password", {
    method: "PATCH",
    token,
    body: { currentPassword, newPassword },
  });
}

/** How the parent confirms that it is them: their password, or a new token from Google's button. */
export type ParentProof = { password: string } | { credential: string };

/** DELETE /families/me (BE-13): the account, the family and the children's data, for good. */
export async function deleteFamilyAccount(
  token: string,
  proof: ParentProof,
): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>("/api/v1/families/me", {
    method: "DELETE",
    token,
    body: proof,
  });
  return result.ok ? { ok: true, data: undefined } : result;
}

/** What the email change needs to know of an account. */
export type EmailAccount = Pick<FamilyAccount, "email" | "googleLinked" | "passwordUnset">;

/** The three steps of a new email, at the parent's routes or the content admin's (the same API). */
export type EmailCalls = {
  /** A code goes to the new address. The email has not changed yet. */
  start: (token: string, email: string, proof: ParentProof) => Promise<ApiResult<unknown>>;
  /** A new code, which replaces the one before. */
  resend: (token: string) => Promise<ApiResult<unknown>>;
  /** The right code makes the new address the account's email. */
  confirm: (token: string, code: string) => Promise<ApiResult<{ email: string }>>;
};

/** The email change at `base` (POST base, base/resend and base/confirm). */
export function emailCalls(base: string): EmailCalls {
  return {
    start: (token, email, proof) =>
      apiRequest<unknown>(base, { method: "POST", token, body: { email, ...proof } }),
    resend: (token) => apiRequest<unknown>(`${base}/resend`, { method: "POST", token }),
    confirm: (token, code) =>
      apiRequest<{ email: string }>(`${base}/confirm`, { method: "POST", token, body: { code } }),
  };
}

/** The parent's: POST /families/me/email, /resend and /confirm. */
export const FAMILY_EMAIL = emailCalls("/api/v1/families/me/email");
export const startEmailChange = FAMILY_EMAIL.start;
export const resendEmailCode = FAMILY_EMAIL.resend;
export const confirmEmailChange = FAMILY_EMAIL.confirm;

/** Why a step of the email change failed, as a dictionary key under `emailDialog.problems`. */
export type EmailProblem =
  | "same"
  | "taken"
  | "wrongPassword"
  | "wrongCode"
  | "expired"
  | "notSent"
  | "mismatch"
  | "googleExpired"
  | "tooMany"
  | "failed";

const EMAIL_PROBLEMS: Record<string, EmailProblem> = {
  same_email: "same",
  email_taken: "taken",
  wrong_password: "wrongPassword",
  wrong_code: "wrongCode",
  code_expired: "expired",
  email_not_sent: "notSent",
  google_mismatch: "mismatch",
  google_expired: "googleExpired",
};

export function emailProblem(error: ApiError): EmailProblem {
  if (error.status === 429) return "tooMany";
  return EMAIL_PROBLEMS[error.code ?? ""] ?? "failed";
}

/**
 * Only what the draft changes, as the API saves only the fields sent. The name is trimmed, and
 * the country is sent only once one is chosen (the API cannot clear it).
 */
export function accountChanges(account: FamilyAccount, draft: AccountDraft): AccountChanges {
  const name = draft.name.trim();
  return {
    ...(name !== account.name ? { name } : {}),
    ...(draft.country && draft.country !== account.country ? { country: draft.country } : {}),
  };
}

/**
 * Why a password change, or deleting the account, failed: the current password is wrong (403, not 401, which means signed
 * out), too many wrong tries (429, counted with failed logins), or anything else.
 */
export type PasswordProblem = "wrong" | "too-many" | "failed";

export function passwordProblem(error: ApiError): PasswordProblem {
  if (error.status === 403) return "wrong";
  return error.status === 429 ? "too-many" : "failed";
}

/** Why the confirmation with Google was refused, or undefined for any other failure. */
export function googleProofProblem(error: ApiError): "mismatch" | "expired" | undefined {
  if (error.code === "google_mismatch") return "mismatch";
  return error.code === "google_expired" ? "expired" : undefined;
}

export type GoogleCheck = "accepted" | "mismatch" | "expired" | "tooMany" | "failed";

/**
 * POST /families/me/confirm: "it's me", with a new token from Google's button, for a parent who has no
 * password. It changes nothing. The API counts the refusals.
 */
export async function checkWithGoogle(token: string, credential: string): Promise<GoogleCheck> {
  const result = await apiRequest<unknown>("/api/v1/families/me/confirm", {
    method: "POST",
    token,
    body: { credential },
  });
  if (result.ok) return "accepted";
  if (result.error.kind === "rate-limited") return "tooMany";
  return googleProofProblem(result.error) ?? "failed";
}

export type AccountState =
  { status: "loading" } | { status: "failed" } | { status: "ready"; account: FamilyAccount };

/** The signed-in parent's account, a way to load it again, and a way to keep a saved answer. */
export function useFamilyAccount() {
  const [state, setState] = useState<AccountState>({ status: "loading" });

  const reload = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setState({ status: "loading" });
    const result = await getFamilyAccount(session.token);
    setState(result.ok ? { status: "ready", account: result.data } : { status: "failed" });
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const keep = useCallback((account: FamilyAccount) => setState({ status: "ready", account }), []);

  return { state, reload, keep };
}
