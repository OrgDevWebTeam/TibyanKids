import { type ApiResult, apiRequest } from "@/lib/api/client";
import { type Locale } from "@/i18n/config";

// Child login by QR (docs/contracts/child-login.md). The parent's dashboard shows a QR; the child
// scans it on their own device and is signed in there, for this child only. The code works once,
// for one hour. Until then the API gives the same one, so every screen shows a code that works.

/** A sign-in code for the QR, and when it stops working. */
export type ChildLoginCode = { code: string; expiresAt: string };

/** The child a QR signed in, as the child's screens use it. */
export type SignedInChild = { id: string; name: string };

/** The child's own login: its token, when it ends, and the child. */
export type ChildSignIn = { token: string; expiresAt: string; child: SignedInChild };

/** The child's QR code: the one that works now, or a new one (POST /api/v1/children/:id/child-login). */
export async function createChildLogin(
  token: string,
  childId: string,
): Promise<ApiResult<ChildLoginCode>> {
  const result = await apiRequest<{ code: string; secondsLeft: number }>(
    `/api/v1/children/${encodeURIComponent(childId)}/child-login`,
    { method: "POST", token },
  );
  if (!result.ok) return result;
  const { code, secondsLeft: left } = result.data;
  // By this device's own clock, which may be wrong
  return { ok: true, data: { code, expiresAt: new Date(Date.now() + left * 1000).toISOString() } };
}

/**
 * Signs the child in with the code from the QR (POST /api/v1/auth/child-login, no login). Every
 * refusal (used, expired, replaced, inactive) is a 401.
 */
export async function signInChild(code: string): Promise<ApiResult<ChildSignIn>> {
  const result = await apiRequest<{
    token: string;
    expiresAt: string;
    child: { id: string; name: string };
  }>("/api/v1/auth/child-login", { method: "POST", body: { code } });
  if (!result.ok) return result;
  const { token, expiresAt, child } = result.data;
  return {
    ok: true,
    data: { token, expiresAt, child: { id: String(child.id), name: child.name } },
  };
}

/**
 * What the QR holds: the web app's child-login page with the code after a `#`. A browser never
 * sends what follows `#` to a server, so the code stays out of every log.
 */
export function childLoginLink(origin: string, locale: Locale, code: string): string {
  return `${origin}/${locale}/child-login#${encodeURIComponent(code)}`;
}

/** The code in a child-login address's `#`, or null when there is none. */
export function codeFromHash(hash: string): string | null {
  const code = decodeURIComponent(hash.replace(/^#/, "")).trim();
  return /^[A-Za-z0-9_-]{8,200}$/.test(code) ? code : null;
}

/** Whole seconds until `expiresAt`, never below zero. */
export function secondsLeft(expiresAt: string, now: number): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
}

/** "01:00:00", as the design's "New code in 01:00:00". */
export function clockOf(seconds: number): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(seconds / 3600))}:${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`;
}
