import { type ApiResult, apiRequest } from "@/shared/api/client";

// The family's consent (FE-03, FR-PRIV): Figma "tibyan v2", section 15 "Privacy and consent". The
// design asks once, for the whole family; the API records it child by child (#136). A child stays
// `pending_consent`, and the child's day, placement test and Quran sessions answer 403, until it
// is granted. Withdrawing sends the child back to `pending_consent` and deletes the child's photo
// and recordings for good. The API needs a verified email for either (403 otherwise).

/** The policy the parent agrees to, as the API records it (Musa, 02/12). */
export const POLICY_VERSION = "v1";

export type ConsentDecision = "granted" | "withdrawn";

/** What the family's consent needs from a child. */
export type ConsentChild = { id: string; status: "pending_consent" | "active" | "archived" };

const consentPath = "/api/v1/consents";

/**
 * Records the parent's decision for one child (POST /consents). A child already in that state
 * (409: granted twice, or nothing to withdraw) counts as done: another tab may have got there
 * first.
 */
export async function recordConsent(
  token: string,
  childId: string,
  status: ConsentDecision,
): Promise<ApiResult<void>> {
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

/**
 * The family's one choice (Read me, section 15): "unanswered" for an account from before the sign-up
 * form asked, until the parent accepts; "accepted" (since the date of the first child's consent, or
 * of the sign-up); or "not-accepted" (withdrawn). `waiting` lists the children the accepted choice
 * has not reached yet, such as a child just added: their consent is recorded at once.
 */
export type FamilyChoice =
  | { state: "unanswered" }
  | { state: "accepted"; since?: string; waiting: string[] }
  | { state: "not-accepted" };

/**
 * Works out the family's choice from what the API records per child. A family without children has
 * no record yet, so `answer` carries the choice until a child is added. A later withdrawal counts
 * over the consent given at sign-up.
 */
export function familyChoice(
  children: ConsentChild[],
  latest: ReadonlyMap<string, ConsentRecord | undefined>,
  answer: FamilyAnswer = {},
): FamilyChoice {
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

/**
 * Records one decision for the whole family: granting asks for every child still waiting, and
 * withdrawing for every child who has it. The requests run together; the first failure is
 * returned, and the children it did not reach keep their state, so trying again finishes the rest.
 */
export async function recordFamilyConsent(
  token: string,
  children: ConsentChild[],
  status: ConsentDecision,
): Promise<ApiResult<void>> {
  const from = status === "granted" ? "pending_consent" : "active";
  const results = await Promise.all(
    children
      .filter((child) => child.status === from)
      .map((child) => recordConsent(token, child.id, status)),
  );
  return results.find((result) => !result.ok) ?? { ok: true, data: undefined };
}
