import { useCallback, useEffect, useRef, useState } from "react";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import {
  type ConsentChild,
  type ConsentRecord,
  type FamilyChoice,
  familyChoice,
  latestConsent,
  recordConsent,
  recordFamilyConsent,
  signUpConsent,
} from "@/features/parent/api/consent-api";

export type FamilyConsentState =
  { status: "loading" } | { status: "failed" } | { status: "ready"; choice: FamilyChoice };

// The account that accepted on the terms page in this sign-in. Memory, like the session itself: the
// API holds the choice on the children, and a family without any has nowhere to keep it.
let acceptedBy: string | undefined;

/**
 * The family's consent (section 15): given on the sign-up form, and worked out from each child's
 * newest record. A child the consent has not reached yet (just added) has it recorded once, quietly.
 * An older account, from before the form asked, accepts on the terms page (`accept`). Consent
 * changes the children's status, so `onChange` reloads them.
 */
export function useFamilyConsent(kids: ConsentChild[], onChange: () => void) {
  const [records, setRecords] = useState<Map<string, ConsentRecord | undefined>>();
  const [failed, setFailed] = useState(false);
  const [signUpConsentAt, setSignUpConsentAt] = useState<string>();
  const [acceptedNow, setAcceptedNow] = useState(() => {
    const session = getSession();
    return session.status === "signed-in" && session.account.userId === acceptedBy;
  });
  const asked = useRef(new Set<string>());
  // The latest callback, so a new function from the page does not ask again.
  const changed = useRef(onChange);
  useEffect(() => {
    changed.current = onChange;
  });
  const key = kids.map((kid) => `${kid.id}:${kid.status}`).join(",");

  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let current = true;
    const ids = key
      ? key
          .split(",")
          .filter((item) => !item.endsWith(":archived"))
          .map((item) => item.split(":")[0] ?? "")
      : [];
    // Once a child has the consent, the one from the sign-up form adds nothing.
    const hasActive = key.split(",").some((item) => item.endsWith(":active"));
    void Promise.all([
      Promise.all(ids.map((id) => latestConsent(session.token, id))),
      hasActive ? undefined : signUpConsent(session.token),
    ]).then(([answers, signUp]) => {
      if (!current) return;
      if (answers.some((result) => !result.ok) || signUp?.ok === false) return setFailed(true);
      setFailed(false);
      if (signUp?.ok) setSignUpConsentAt(signUp.data);
      setRecords(
        new Map(ids.map((id, index) => [id, answers[index]?.ok ? answers[index].data : undefined])),
      );
    });
    return () => {
      current = false;
    };
  }, [key]);

  const choice = records
    ? familyChoice(kids, records, { acceptedNow, signUpConsentAt })
    : undefined;
  const waiting = choice?.state === "accepted" ? choice.waiting.join(",") : "";

  // A child added after the family accepted is covered by that choice: record it for them too,
  // once.
  useEffect(() => {
    const session = getSession();
    const ids = waiting ? waiting.split(",").filter((id) => !asked.current.has(id)) : [];
    if (session.status !== "signed-in" || ids.length === 0) return;
    for (const id of ids) asked.current.add(id);
    void Promise.all(ids.map((id) => recordConsent(session.token, id, "granted"))).then(
      (results) => {
        if (results.some((result) => result.ok)) changed.current();
      },
    );
  }, [waiting]);

  /** Accepts for every child who has no consent yet, then reloads the children. */
  const accept = useCallback(async (): Promise<ApiResult<void>> => {
    const session = getSession();
    if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
    const result = await recordFamilyConsent(session.token, kids, "granted");
    if (!result.ok) return result;
    // Recorded just now: until the children reload they still look as if they wait for it.
    for (const kid of kids) asked.current.add(kid.id);
    acceptedBy = session.account.userId;
    setAcceptedNow(true);
    changed.current();
    return result;
  }, [kids]);

  const state: FamilyConsentState = choice
    ? { status: "ready", choice }
    : failed
      ? { status: "failed" }
      : { status: "loading" };

  return { state, accept };
}
