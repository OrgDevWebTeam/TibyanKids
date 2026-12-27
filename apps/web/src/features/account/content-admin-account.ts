import { useCallback, useEffect, useState } from "react";
import { type Locale } from "@/i18n/config";
import { type ApiResult, apiRequest } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// The content admin's own Admin profile (docs/contracts/content-admin-profile.md): their details,
// the site language, the notification switches and a new email. Both PATCH routes save only the
// fields sent and answer with the whole account.

/** The switches, in the order Admin profile lists them (tibyan v2 "content admin" 434-168251). */
export const ADMIN_NOTIFICATION_KEYS = [
  "reviewDecisions",
  "contentReports",
  "productNews",
] as const;
export type AdminNotificationKey = (typeof ADMIN_NOTIFICATION_KEYS)[number];

export type ContentAdminAccount = {
  name: string;
  email: string;
  locale: Locale;
  /** ISO time. */
  joinedAt: string;
  /** ISO time; null while the password is the first one. */
  passwordChangedAt: string | null;
  notifications: Record<AdminNotificationKey, boolean>;
};

/** What PATCH /content-admin/me can change. */
export type ContentAdminChanges = { name?: string; locale?: Locale };

type AccountResponse = { account: ContentAdminAccount };

/** The content admin's own account; the reviewer's is REVIEWER_ME, with no notification switches. */
export const ME = "/api/v1/content-admin/me";
export const REVIEWER_ME = "/api/v1/reviewer/me";

/** GET /content-admin/me (or the reviewer's). */
export async function getContentAdminAccount(
  token: string,
  base = ME,
): Promise<ApiResult<ContentAdminAccount>> {
  const result = await apiRequest<AccountResponse>(base, { token });
  return result.ok ? { ok: true, data: result.data.account } : result;
}

/** PATCH /content-admin/me: the name and the site language. */
export async function updateContentAdminAccount(
  token: string,
  changes: ContentAdminChanges,
  base = ME,
): Promise<ApiResult<ContentAdminAccount>> {
  const result = await apiRequest<AccountResponse>(base, { method: "PATCH", token, body: changes });
  return result.ok ? { ok: true, data: result.data.account } : result;
}

/** PATCH /content-admin/me/notifications: only the switches sent change. */
export async function updateContentAdminNotifications(
  token: string,
  changes: Partial<Record<AdminNotificationKey, boolean>>,
): Promise<ApiResult<ContentAdminAccount>> {
  const result = await apiRequest<AccountResponse>(`${ME}/notifications`, {
    method: "PATCH",
    token,
    body: changes,
  });
  return result.ok ? { ok: true, data: result.data.account } : result;
}

/** The name to save: only when it changed, trimmed as the API keeps it. */
export function nameChange(account: ContentAdminAccount, name: string): ContentAdminChanges {
  const trimmed = name.trim();
  return trimmed !== account.name ? { name: trimmed } : {};
}

/** True when the edit form's email is a new address (the API refuses the same one). */
export function isNewEmail(account: ContentAdminAccount, email: string): boolean {
  return email.trim().toLowerCase() !== account.email.toLowerCase();
}

type AccountState =
  { status: "loading" } | { status: "failed" } | { status: "ready"; account: ContentAdminAccount };

/** The account, read once; `keep` takes what an answer gave. */
export function useContentAdminAccount(base = ME) {
  const [state, setState] = useState<AccountState>({ status: "loading" });

  const reload = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setState({ status: "loading" });
    const result = await getContentAdminAccount(session.token, base);
    setState(result.ok ? { status: "ready", account: result.data } : { status: "failed" });
  }, [base]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const keep = useCallback(
    (account: ContentAdminAccount) => setState({ status: "ready", account }),
    [],
  );

  return { state, reload, keep };
}
