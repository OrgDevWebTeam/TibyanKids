import { useCallback, useEffect, useRef, useState } from "react";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import {
  type ConsentChild,
  type ConsentRecord,
  type FamilyChoice,
  type SessionAnswer,
  familyChoice,
  latestConsent,
  recordConsent,
  recordFamilyConsent,
} from "./consent-api";

export type FamilyConsentState =
  { status: "loading" } | { status: "failed" } | { status: "ready"; choice: FamilyChoice };

// The answer the API cannot hold (a family without children, or a rejection), for this sign-in
// only: memory, like the session itself, and tied to the account that gave it.
let sessionAnswer: { userId: string; answer: SessionAnswer } | undefined;

function answerFor(userId: string): SessionAnswer | undefined {
  return sessionAnswer?.userId === userId ? sessionAnswer.answer : undefined;
}

/**
 * The family's consent (section 15): its choice, worked out from each child's newest record, and
 * the three things the parent can do with it. Accepting and withdrawing change the children's
 * status, so `onChange` reloads them. Children the accepted choice has not reached yet (added
 * after it) are asked for once, quietly.
 */
export function useFamilyConsent(kids: ConsentChild[], onChange: () => void) {
  const [records, setRecords] = useState<Map<string, ConsentRecord | undefined>>();
  const [failed, setFailed] = useState(false);
  const [answer, setAnswer] = useState<SessionAnswer | undefined>(() => {
    const session = getSession();
    return session.status === "signed-in" ? answerFor(session.account.userId) : undefined;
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
    void Promise.all(ids.map((id) => latestConsent(session.token, id))).then((answers) => {
      if (!current) return;
      if (answers.some((result) => !result.ok)) return setFailed(true);
      setFailed(false);
      setRecords(
        new Map(ids.map((id, index) => [id, answers[index]?.ok ? answers[index].data : undefined])),
      );
    });
    return () => {
      current = false;
    };
  }, [key]);

  const choice = records ? familyChoice(kids, records, answer) : undefined;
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

  const remember = useCallback((next: SessionAnswer) => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    sessionAnswer = { userId: session.account.userId, answer: next };
    setAnswer(next);
  }, []);

  /** Records the family's decision for every child it applies to, then reloads the children. */
  const decide = useCallback(
    async (status: "granted" | "withdrawn"): Promise<ApiResult<void>> => {
      const session = getSession();
      if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
      const result = await recordFamilyConsent(session.token, kids, status);
      if (!result.ok) return result;
      remember(status === "granted" ? "accepted" : "rejected");
      changed.current();
      return result;
    },
    [kids, remember],
  );

  const state: FamilyConsentState = choice
    ? { status: "ready", choice }
    : failed
      ? { status: "failed" }
      : { status: "loading" };

  return {
    state,
    accept: useCallback(() => decide("granted"), [decide]),
    /** Rejecting records nothing: the children stay without consent (the API has no "rejected"). */
    reject: useCallback(() => remember("rejected"), [remember]),
    withdraw: useCallback(() => decide("withdrawn"), [decide]),
  };
}
