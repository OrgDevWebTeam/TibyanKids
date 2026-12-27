import { useCallback, useEffect, useState } from "react";
import { type Locale } from "@/shared/i18n/config";
import { type ApiResult, apiRequest } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";

// The content admin's and the reviewer's own Settings (docs/contracts/content-admin-profile.md):
// their details, the site language and a new email. PATCH saves only the fields sent and answers
// with the whole account. The content admin's notification switches are no longer shown
// (Mousa, 2026-12-27), though the API still keeps them.

export type ContentAdminAccount = {
  name: string;
  email: string;
  locale: Locale;
  /** ISO time. */
  joinedAt: string;
  /** ISO time; null while the password is the first one. */
  passwordChangedAt: string | null;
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
