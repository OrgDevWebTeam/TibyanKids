import { type ApiResult, apiRequest } from "@/shared/api/client";
import {
  type AuthResponse,
  type ClosedAccount,
  type SignedInAccount,
  closedAccount,
  toSignedIn,
} from "./account";

/** The name and email of a Google account that has no Tibyan Kids account yet. */
export type GoogleProfile = { name: string; email: string };

/**
 * Why Google sign-in stopped, as a dictionary key under `auth.google.errors`, or under `auth.closed`
 * for an account that an admin closed.
 */
export type GoogleProblem =
  "usePassword" | "refused" | "expired" | "unavailable" | "tooManyTries" | "failed" | ClosedAccount;

/** What sending Google's token did: signed in, a new parent who must sign up first, or a problem. */
export type GoogleLogin =
  | { kind: "signed-in"; signedIn: SignedInAccount; email: string }
  | { kind: "new"; profile: GoogleProfile }
  | { kind: "problem"; problem: GoogleProblem };

type GoogleAnswer = AuthResponse & { user: { email: string } };

const PROBLEM_BY_CODE: Partial<Record<string, GoogleProblem>> = {
  use_password: "usePassword",
  google_refused: "refused",
  google_token_invalid: "expired",
  google_off: "unavailable",
  google_unavailable: "unavailable",
};

/** What came of signing in with Google. */
export function toGoogleLogin(result: ApiResult<GoogleAnswer>): GoogleLogin {
  if (result.ok) {
    return { kind: "signed-in", signedIn: toSignedIn(result.data), email: result.data.user.email };
  }
  const { code, kind, body } = result.error;
  if (code === "no_account") {
    const profile = body?.profile as Partial<GoogleProfile> | undefined;
    if (profile?.email) {
      return { kind: "new", profile: { name: profile.name ?? "", email: profile.email } };
    }
  }
  const problem =
    kind === "rate-limited"
      ? "tooManyTries"
      : (closedAccount(code) ?? PROBLEM_BY_CODE[code ?? ""] ?? "failed");
  return { kind: "problem", problem };
}

/** Logs in with the token from Google's button (POST /api/v1/auth/google). */
export async function logInWithGoogle(credential: string): Promise<GoogleLogin> {
  return toGoogleLogin(
    await apiRequest<GoogleAnswer>("/api/v1/auth/google", { method: "POST", body: { credential } }),
  );
}

/** What a new parent adds to their Google account to sign up. */
export type NewGoogleParent = {
  credential: string;
  name: string;
  policyVersion: string;
  /** The parent consented to their children's data and voice recordings. */
  childConsent: true;
  country?: string;
};

/** Creates the parent and the family, signed in at once (POST /api/v1/auth/google/register). */
export async function registerWithGoogle(parent: NewGoogleParent): Promise<GoogleLogin> {
  return toGoogleLogin(
    await apiRequest<GoogleAnswer>("/api/v1/auth/google/register", {
      method: "POST",
      body: parent,
    }),
  );
}
