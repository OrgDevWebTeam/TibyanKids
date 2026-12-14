import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { encode } from "uqr";
import {
  type ChildLoginCode,
  childLoginLink,
  clockOf,
  createChildLogin,
  secondsLeft,
} from "@/features/children/child-login-api";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { ShieldCheckIcon } from "@/features/dashboard/dashboard-icons";
import { Avatar, FOCUS_RING, type SidebarChild } from "@/features/dashboard/parent-frame";
import { DashboardDialog, DialogClose } from "./dashboard-dialog";

// "QR code pop-up" ("tibyan v2", Child menu → QR code): the child scans it with their own device
// and is signed in there (docs/contracts/child-login.md). The header (the child's avatar, "Sign-in
// QR code" and the child's age line, ✕), the QR on a white card in both themes, and the info panel
// ("New code in 01:00:00", "This code changes regularly for security."). A code works once, for an
// hour: when the clock reaches zero the pop-up asks for a new one. Closing it does not end the code.

type CodeState =
  { status: "loading" } | { status: "ready"; code: ChildLoginCode } | { status: "failed" };

export function ChildQrDialog({
  child,
  open,
  onClose,
}: {
  child: SidebarChild;
  open: boolean;
  onClose: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.childLogin;
  const titleId = useId();
  const [state, setState] = useState<CodeState>({ status: "loading" });
  const [now, setNow] = useState(() => Date.now());

  // A new code ends the one before it, so only the answer to the latest request may show.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    const request = ++latest.current;
    setState({ status: "loading" });
    const result = await createChildLogin(session.token, child.id);
    if (request !== latest.current) return;
    setNow(Date.now());
    setState(result.ok ? { status: "ready", code: result.data } : { status: "failed" });
  }, [child.id]);

  // A fresh code each time the pop-up opens, for this child.
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  // The clock, once a second while a code shows.
  useEffect(() => {
    if (!open || state.status !== "ready") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [open, state.status]);

  const left = state.status === "ready" ? secondsLeft(state.code.expiresAt, now) : 0;

  // The hour is over: the old code no longer works, so the pop-up shows a new one.
  useEffect(() => {
    if (open && state.status === "ready" && left === 0) void load();
  }, [open, state.status, left, load]);

  const link =
    state.status === "ready" ? childLoginLink(window.location.origin, locale, state.code.code) : "";

  return (
    <DashboardDialog open={open} labelledBy={titleId} width="max-w-[480px]" onEscape={onClose}>
      <div className="flex items-center gap-3 pe-12">
        <Avatar name={child.name} size="header" photo={child.photo} />
        <div className="flex min-w-0 flex-col">
          <h2 id={titleId} className="text-xl leading-7 font-bold text-ink">
            {t.qrTitle}
          </h2>
          <p className="text-sm leading-5 text-ink-muted">{child.details}</p>
        </div>
      </div>
      <DialogClose label={t.close} onClick={onClose} />

      <div className="grid min-h-[266px] place-items-center rounded-2xl border border-line bg-white p-4">
        {state.status === "ready" && (
          <QrImage value={link} label={t.qrLabel.replace("{name}", child.name)} />
        )}
        {state.status === "loading" && (
          <div
            role="status"
            aria-label={t.making}
            className="size-[232px] animate-pulse rounded-xl bg-[#ece9f6] motion-reduce:animate-none"
          />
        )}
        {state.status === "failed" && (
          <div role="alert" className="flex flex-col items-center gap-3 text-center">
            <p className="leading-6 text-[#1a1238]">{t.failed}</p>
            <button
              type="button"
              onClick={() => void load()}
              className={`inline-flex min-h-control items-center rounded-button bg-primary px-4 leading-5 font-bold text-on-primary hover:brightness-105 ${FOCUS_RING}`}
            >
              {t.retry}
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 rounded-xl bg-info-tint p-4">
        <ShieldCheckIcon className="size-5 shrink-0 text-info" />
        <div className="flex flex-col text-sm leading-5">
          <p className="font-bold text-ink">
            {t.newCodeIn.split("{time}")[0]}
            <time dateTime={`PT${left}S`} className="tabular-nums">
              {clockOf(left)}
            </time>
            {t.newCodeIn.split("{time}")[1]}
          </p>
          <p className="text-info">{t.changes}</p>
        </div>
      </div>
    </DashboardDialog>
  );
}

/** The QR drawn as one SVG path: dark modules on the white card, with the quiet zone around them. */
function QrImage({ value, label }: { value: string; label: string }) {
  const path = useMemo(() => {
    const { data, size } = encode(value, { ecc: "M", border: 0 });
    let d = "";
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) if (data[y]?.[x]) d += `M${x} ${y}h1v1h-1z`;
    }
    return { d, size };
  }, [value]);

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${path.size} ${path.size}`}
      shapeRendering="crispEdges"
      className="size-[232px]"
    >
      <path d={path.d} fill="#1a1238" />
    </svg>
  );
}
