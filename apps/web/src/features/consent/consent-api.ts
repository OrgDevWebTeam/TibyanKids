import { type ApiResult, apiRequest } from "@/lib/api/client";

// The parent's consent for a child (FE-03, FR-PRIV). A child stays `pending_consent`, and the
// child's day, placement test and Quran sessions answer 403, until it is recorded. The API needs
// a verified email to record it (403 otherwise) and answers 409 when it is already granted.

/** The policy the parent agrees to, as the API records it (Musa, 02/12). */
export const POLICY_VERSION = "v1";

export type ConsentStatus = {
  childStatus: "pending_consent" | "active" | "archived";
  hasActiveConsent: boolean;
};

const consentPath = "/api/v1/consents";

/** Whether the child has an active consent (GET /consents/:childId/status). */
export async function getConsentStatus(
  token: string,
  childId: string,
): Promise<ApiResult<ConsentStatus>> {
  const result = await apiRequest<ConsentStatus>(
    `${consentPath}/${encodeURIComponent(childId)}/status`,
    { token },
  );
  return result.ok
    ? {
        ok: true,
        data: {
          childStatus: result.data.childStatus,
          hasActiveConsent: result.data.hasActiveConsent,
        },
      }
    : result;
}

/** Records the parent's consent, which makes the child active (POST /consents). */
export async function grantConsent(token: string, childId: string): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>(consentPath, {
    method: "POST",
    token,
    body: { childId, status: "granted", policyVersion: POLICY_VERSION },
  });
  return result.ok ? { ok: true, data: undefined } : result;
}
