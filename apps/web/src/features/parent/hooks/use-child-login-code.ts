import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ChildLoginCode,
  childLoginLink,
  createChildLogin,
  secondsLeft,
} from "@/shared/api/child-login-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

// The child's sign-in code, for the two places that draw it as a QR: the pop-up (Child menu → QR
// code) and the card on Child Profile. A code works once, for an hour (docs/contracts/child-login.md).
// The API gives the same code until then, so the page asks again while it is on the screen: once the
// child has scanned the code, or its hour is over, the new one takes its place by itself.

const CHECK_MS = 10_000;

type CodeState =
  { status: "loading" } | { status: "ready"; code: ChildLoginCode } | { status: "failed" };

type Listener = (childId: string, code: ChildLoginCode) => void;
const listeners = new Set<Listener>();

// One request at a time for a child: of two sent together, the API may keep the code of either, so
// the QR could hold the one that no longer works.
const asking = new Map<string, ReturnType<typeof createChildLogin>>();

/** Asks for a login code, once at a time. */
function askForCode(token: string, childId: string) {
  const sent = asking.get(childId);
  if (sent) return sent;
  const request = createChildLogin(token, childId).finally(() => asking.delete(childId));
  asking.set(childId, request);
  return request;
}

/** Keeps a code that works while `active`. */
export function useChildLoginCode(childId: string, active: boolean) {
  const { locale } = useI18n();
  const [state, setState] = useState<CodeState>({ status: "loading" });
  const [now, setNow] = useState(() => Date.now());

  // Only the answer to the latest request may show.
  const latest = useRef(0);
  /** `quietly`: what is on the screen stays there until the answer, and when there is none. */
  const load = useCallback(
    async (quietly = false) => {
      const session = getSession();
      if (session.status !== "signed-in") return;
      const request = ++latest.current;
      if (!quietly) setState({ status: "loading" });
      const result = await askForCode(session.token, childId);
      if (request !== latest.current) return;
      if (!result.ok)
        return setState((now) => (now.status === "loading" ? { status: "failed" } : now));
      for (const listener of listeners) listener(childId, result.data);
    },
    [childId],
  );

  // A code made here or in the other place: this one shows it too.
  useEffect(() => {
    if (!active) return;
    const listener: Listener = (id, code) => {
      if (id !== childId) return;
      latest.current += 1;
      setNow(Date.now());
      setState((now) =>
        // The same code keeps its clock
        now.status === "ready" && now.code.code === code.code ? now : { status: "ready", code },
      );
    };
    listeners.add(listener);
    void load();
    return () => {
      listeners.delete(listener);
      latest.current += 1;
    };
  }, [active, childId, load]);

  // Used, ended on another screen, or not made the last time: asks again
  useEffect(() => {
    if (!active) return;
    const check = () => {
      if (document.visibilityState === "visible") void load(true);
    };
    const timer = window.setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [active, load]);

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
