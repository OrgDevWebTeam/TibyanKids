import { type ApiResult, apiRequest } from "@/lib/api/client";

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

/** What the parent chose in this session, when the API cannot hold it (see `familyChoice`). */
export type SessionAnswer = "accepted" | "rejected";

/**
 * The family's one choice (Read me, section 15): "unanswered" until the parent picks in the
 * first-visit pop-up, then "accepted" (since the date of the first child's consent) or
 * "not-accepted" (rejected or withdrawn). `waiting` lists the children the accepted choice has not
 * reached yet, such as a child added after it: they are asked for at once.
 */
export type FamilyChoice =
  | { state: "unanswered" }
  | { state: "accepted"; since?: string; waiting: string[] }
  | { state: "not-accepted" };

/**
 * Works out the family's choice from what the API records per child. The API keeps no answer for
 * a family without children, and no "rejected" for a child (only granted and withdrawn), so
 * `answer` carries those choices for this session.
 */
export function familyChoice(
  children: ConsentChild[],
  latest: ReadonlyMap<string, ConsentRecord | undefined>,
  answer?: SessionAnswer,
): FamilyChoice {
  const current = children.filter((child) => child.status !== "archived");
  const active = current.filter((child) => child.status === "active");
  const pending = current.filter((child) => child.status === "pending_consent");

  if (active.length > 0 || answer === "accepted") {
    const dates = active
      .map((child) => latest.get(child.id))
      .flatMap((record) => (record?.status === "granted" ? [record.at] : []))
      .sort();
    const waiting = pending.filter((child) => !latest.get(child.id)).map((child) => child.id);
    return { state: "accepted", ...(dates[0] ? { since: dates[0] } : {}), waiting };
  }
  const withdrawn = pending.some((child) => latest.get(child.id)?.status === "withdrawn");
  return withdrawn || answer === "rejected" ? { state: "not-accepted" } : { state: "unanswered" };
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
