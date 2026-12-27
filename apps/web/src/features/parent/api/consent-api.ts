import { type ApiResult, apiRequest } from "@/shared/api/client";

// The family's consent (FE-03, FR-PRIV): asked once, recorded child by child. Withdrawing deletes for good.

/** The policy the parent agrees to, as the API records it (Musa, 02/12). */
export const POLICY_VERSION = "v1";

export type ConsentDecision = "granted" | "withdrawn";

/** What the family's consent needs from a child. */
export type ConsentChild = { id: string; status: "pending_consent" | "active" | "archived" };

const consentPath = "/api/v1/consents";

/** Records the parent's decision for one child. */
export async function recordConsent(
  token: string,
  childId: string,
  status: ConsentDecision,
): Promise<ApiResult<void>> {
  // 409 counts as done: another tab may have got there first
  const result = await apiRequest<unknown>(consentPath, {
    method: "POST",
    token,
    body: { childId, status, policyVersion: POLICY_VERSION },
  });
  if (result.ok || result.error.kind === "conflict") return { ok: true, data: undefined };
  return result;
}

/** A recorded decision and when it was made, as GET /consents/:childId lists it. */
export type ConsentRecord = { status: ConsentDecision; at: string };

/** The child's newest decision (GET /consents/:childId, newest first), if there is one. */
export async function latestConsent(
  token: string,
  childId: string,
): Promise<ApiResult<ConsentRecord | undefined>> {
  const result = await apiRequest<{ consents: { status: ConsentDecision; createdAt: string }[] }>(
    `${consentPath}/${encodeURIComponent(childId)}`,
    { token },
  );
  if (!result.ok) return result;
  const [latest] = result.data.consents;
  return { ok: true, data: latest && { status: latest.status, at: latest.createdAt } };
}

/** When the parent consented for their children on the sign-up form (GET /families/me), if they did. */
export async function signUpConsent(token: string): Promise<ApiResult<string | undefined>> {
  const result = await apiRequest<{ account: { childConsentAt?: string } }>("/api/v1/families/me", {
    token,
  });
  return result.ok ? { ok: true, data: result.data.account.childConsentAt } : result;
}

/** A choice the API does not hold on a child yet (see `familyChoice`). */
export type FamilyAnswer = {
  /** The parent accepted on the terms page, in this sign-in. */
  acceptedNow?: boolean;
  /** ISO time: the parent consented for their children on the sign-up form. */
  signUpConsentAt?: string;
};

/** The family's one choice. `waiting` lists the children it has not reached yet, such as one just added. */
export type FamilyChoice =
  | { state: "unanswered" }
  | { state: "accepted"; since?: string; waiting: string[] }
  | { state: "not-accepted" };

/** The family's choice, from what the API keeps for each child. */
export function familyChoice(
  children: ConsentChild[],
  latest: ReadonlyMap<string, ConsentRecord | undefined>,
  answer: FamilyAnswer = {},
): FamilyChoice {
  // Without children there is no record yet, so `answer` carries the choice
  const current = children.filter((child) => child.status !== "archived");
  const active = current.filter((child) => child.status === "active");
  const pending = current.filter((child) => child.status === "pending_consent");
  const withdrawn = pending.some((child) => latest.get(child.id)?.status === "withdrawn");

  if (active.length > 0 || answer.acceptedNow || (answer.signUpConsentAt && !withdrawn)) {
    const dates = active
      .map((child) => latest.get(child.id))
      .flatMap((record) => (record?.status === "granted" ? [record.at] : []))
      .sort();
    const since = dates[0] ?? answer.signUpConsentAt;
    const waiting = pending.filter((child) => !latest.get(child.id)).map((child) => child.id);
    return { state: "accepted", ...(since ? { since } : {}), waiting };
  }
  return { state: withdrawn ? "not-accepted" : "unanswered" };
}

/** Records one decision for every child it concerns. */
export async function recordFamilyConsent(
  token: string,
  children: ConsentChild[],
  status: ConsentDecision,
): Promise<ApiResult<void>> {
  // The first failure is returned; trying again finishes the rest
  const from = status === "granted" ? "pending_consent" : "active";
  const results = await Promise.all(
    children
      .filter((child) => child.status === from)
      .map((child) => recordConsent(token, child.id, status)),
  );
  return results.find((result) => !result.ok) ?? { ok: true, data: undefined };
}
