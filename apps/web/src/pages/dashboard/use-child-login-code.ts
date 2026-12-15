import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ChildLoginCode,
  childLoginLink,
  createChildLogin,
  secondsLeft,
} from "@/features/children/child-login-api";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";

// The child's sign-in code, for the two places that draw it as a QR: the pop-up (Child menu → QR
// code) and the card on Child Profile. A code works once, for an hour, and a new one ends the one
// before it (docs/contracts/child-login.md), so both places always show the newest code.

type CodeState =
  { status: "loading" } | { status: "ready"; code: ChildLoginCode } | { status: "failed" };

type Listener = (childId: string, code: ChildLoginCode) => void;
const listeners = new Set<Listener>();

// One request at a time for a child: of two sent together, the API may keep the code of either, so
// the QR could hold the one that no longer works.
const asking = new Map<string, ReturnType<typeof createChildLogin>>();

function askForCode(token: string, childId: string) {
  const sent = asking.get(childId);
  if (sent) return sent;
  const request = createChildLogin(token, childId).finally(() => asking.delete(childId));
  asking.set(childId, request);
  return request;
}

/** Asks for a code while `active`, and for the next one when its hour is over. */
export function useChildLoginCode(childId: string, active: boolean) {
  const { locale } = useI18n();
  const [state, setState] = useState<CodeState>({ status: "loading" });
  const [now, setNow] = useState(() => Date.now());

  // Only the answer to the latest request may show.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    const request = ++latest.current;
    setState({ status: "loading" });
    const result = await askForCode(session.token, childId);
    if (request !== latest.current) return;
    if (!result.ok) return setState({ status: "failed" });
    for (const listener of listeners) listener(childId, result.data);
  }, [childId]);

  // A code made here or in the other place: this one shows it too.
  useEffect(() => {
    if (!active) return;
    const listener: Listener = (id, code) => {
      if (id !== childId) return;
      latest.current += 1;
      setNow(Date.now());
      setState({ status: "ready", code });
    };
    listeners.add(listener);
    void load();
    return () => {
      listeners.delete(listener);
      latest.current += 1;
    };
  }, [active, childId, load]);

  // The clock, once a second while a code shows.
  useEffect(() => {
    if (!active || state.status !== "ready") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active, state.status]);

  const left = state.status === "ready" ? secondsLeft(state.code.expiresAt, now) : 0;

  // The hour is over: the old code no longer works, so a new one takes its place.
  useEffect(() => {
    if (active && state.status === "ready" && left === 0) void load();
  }, [active, state.status, left, load]);

  const link =
    state.status === "ready" ? childLoginLink(window.location.origin, locale, state.code.code) : "";
  return { status: state.status, left, link, load };
}
