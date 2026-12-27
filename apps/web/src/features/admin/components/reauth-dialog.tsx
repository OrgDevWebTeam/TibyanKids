import { useCallback, useEffect, useRef, useState, type ReactNode, type FormEvent } from "react";
import { AlertBanner } from "@tibyan/ui";
import { apiRequest, type ApiResult, type ApiError } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  ReauthTitle,
  ReauthPassword,
  ReauthButtons,
  ShieldCheckIcon,
  type Receipt,
  type Context,
  glyph,
} from "./reauth-parts";

const LockIcon = glyph("M5 10H19V21H5Z M8 10V7a4 4 0 0 1 8 0V10");

const circle = "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20";

const ClockIcon = glyph(circle + " M12 6V12L16 14");

const CircleCheckIcon = glyph(circle + " M7 12L11 16L17 9");

const eye = "M2 12Q12 -3 22 12Q12 27 2 12Z M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0";

const EyeIcon = glyph(eye),
  EyeOffIcon = glyph(eye + " M3 3L21 21");

type Operation = { path: string; values: Record<string, unknown> };

type Props = {
  token: string;
  operations: Operation[];
  title: ReactNode;
  summary: ReactNode;
  risk: ReactNode;
  riskTitle?: string;
  /** What to say when someone else changed the same thing first. */
  conflict?: string;
  /** What to say when the API refuses the values. */
  invalid?: string;
  /** What to say for the API's own error codes. */
  problems?: Record<string, string>;
  close: () => void;
  finish: (receipt: Receipt) => void;
  success: ReactNode;
  partial?: (completed: number, error: ApiError) => void;
  download?: (password: string, id: string) => Promise<ApiResult<Receipt>>;
};

/** Asks for the admin's password before a risky change. */
export function ReauthDialog({
  token,
  operations,
  title,
  summary,
  risk,
  riskTitle,
  conflict,
  invalid,
  problems,
  close,
  finish,
  success,
  partial,
  download,
}: Props) {
  const { dict, locale } = useI18n(),
    t = dict.admin.reauth,
    c = dict.admin.customers;
  const modal = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null),
    pending = useRef(false);
  const [actions] = useState(operations);
  const [revision, restart] = useState(0);
  const [contexts, setContexts] = useState<Context[]>([]);
  const [busy, setBusy] = useState(false),
    [visible, show] = useState(false);
  const [expired, expire] = useState(false),
    [error, setError] = useState(""),
    [failure, fail] = useState("");
  const [receipt, complete] = useState<Receipt>();
  const [deadline, setDeadline] = useState(0);
  const Eye = visible ? EyeOffIcon : EyeIcon;
  const Icon = receipt ? CircleCheckIcon : expired ? ClockIcon : ShieldCheckIcon;
  const locked = useCallback(
    (e: ApiError) =>
      typeof e.body?.retryAfter === "number"
        ? [t.locked, e.body.retryAfter, t.seconds].join(" ")
        : t.limit,
    [t],
  );
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    let live = true;
    const started = Date.now();
    void Promise.all(
      actions.map(({ path, values }) =>
        apiRequest<Context>("/api/v1/admin/reauthentication", {
          token,
          method: "POST",
          body: { path, values },
        }),
      ),
    ).then((results) => {
      if (!live) return;
      const ids: Context[] = [];
      for (const r of results) {
        if (!r.ok) {
          fail(r.error.kind === "rate-limited" ? locked(r.error) : t.start);
          return;
        }
        ids.push(r.data);
      }
      setDeadline(started + Math.min(...ids.map((x) => x.remainingMs)));
      setContexts(ids);
    });
    return () => {
      live = false;
    };
  }, [actions, revision, token, t, locked]);
  useEffect(() => {
    if (busy || receipt || failure || expired || !deadline) return;
    input.current?.focus();
    const timer = setTimeout(
      () => {
        if (!pending.current) {
          if (input.current) input.current.value = "";
          show(false);
          expire(true);
        }
      },
      Math.max(0, deadline - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [busy, deadline, receipt, expired, failure]);
  function dismiss() {
    if (pending.current) return;
    if (input.current) input.current.value = "";
    if (receipt) finish(receipt);
    else close();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current || !input.current?.value || contexts.length !== actions.length) return;
    const password = input.current.value;
    input.current.value = "";
    show(false);
    if (Date.now() >= deadline) {
      expire(true);
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    let last: Receipt = {};
    try {
      for (const [i, op] of actions.entries()) {
        const session = getSession();
        if (session.status !== "signed-in" || session.token !== token) {
          fail(t.unknown);
          return;
        }
        const confirmationId = contexts[i]!.confirmationId;
        const result = download
          ? await download(password, confirmationId)
          : await apiRequest<Receipt>("/api/v1/admin" + op.path, {
              token,
              method: op.path.endsWith("/role") ? "PATCH" : "POST",
              body: { ...op.values, password, confirmationId },
            });
        if (!result.ok) {
          const e = result.error;
          if (i && partial) {
            partial(i, e);
            return;
          }
          if (e.code === "confirmation_expired") {
            expire(true);
            return;
          }
          if (e.code === "wrong_password") {
            const { remaining, lockSeconds } = e.body ?? {};
            if (remaining === 0) fail(locked(e));
            else
              setError(
                [
                  t.wrong,
                  typeof remaining === "number" ? t.attempts + " " + remaining : "",
                  typeof lockSeconds === "number"
                    ? "(" + lockSeconds / 60 + " " + t.minutes + ")"
                    : "",
                ].join(" "),
              );
            return;
          }
          const known = e.code && problems?.[e.code];
          if (known) {
            fail(known);
            return;
          }
          fail(
            e.kind === "rate-limited"
              ? locked(e)
              : e.kind === "conflict"
                ? (conflict ?? c.conflict)
                : e.kind === "invalid"
                  ? (invalid ?? c.invalid)
                  : e.kind === "network" || !e.status || e.status >= 500
                    ? t.unknown
                    : c.failed,
          );
          return;
        }
        last = result.data;
      }
      complete(last);
    } catch {
      fail(t.unknown);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={modal}
      aria-labelledby="reauth-title"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      className="m-auto max-h-[92dvh] w-[min(30rem,94vw)] overflow-y-auto rounded-3xl bg-surface p-6 text-start text-sm leading-relaxed text-ink backdrop:bg-black/60"
    >
      <form onSubmit={(e) => void submit(e)} className="grid gap-4">
        <ReauthTitle
          receipt={receipt}
          error={error}
          expired={expired}
          failure={failure}
          Icon={Icon}
          busy={busy}
          dismiss={dismiss}
        />
        <section className="max-h-40 space-y-1 overflow-auto rounded-control bg-surface-muted p-3 [overflow-wrap:anywhere]">
          <p className="text-xs font-bold text-ink-muted">{t.about}</p>
          <strong>{title}</strong>
          <div>{summary}</div>
        </section>
        {receipt ? (
          <div role="status">
            <AlertBanner tone="success" title={download ? t.download : t.applied}>
              {success} {receipt.sessionsRevoked && t.revoked}{" "}
              {receipt.codeSent === false && c.unsent}{" "}
              {receipt.auditId && actions.length === 1 && (
                <p className="break-all">
                  {receipt.auditId}{" "}
                  {receipt.auditedAt && new Date(receipt.auditedAt).toLocaleString(locale)}
                </p>
              )}
            </AlertBanner>
          </div>
        ) : expired ? (
          <div role="alert">
            <AlertBanner tone="warning" title={t.expired}>
              {t.timeout}
            </AlertBanner>
          </div>
        ) : failure ? (
          <div role="alert">
            <AlertBanner tone="danger">{failure}</AlertBanner>
          </div>
        ) : (
          <ReauthPassword
            riskTitle={riskTitle}
            risk={risk}
            error={error}
            input={input}
            visible={visible}
            busy={busy}
            contexts={contexts}
            show={show}
            Eye={Eye}
          />
        )}
        <p className="flex gap-2 text-xs leading-5 text-ink-muted">
          <LockIcon className="size-4 shrink-0" />
          {t.audit}
        </p>
        <ReauthButtons
          receipt={receipt}
          failure={failure}
          dismiss={dismiss}
          busy={busy}
          expired={expired}
          setContexts={setContexts}
          setDeadline={setDeadline}
          expire={expire}
          setError={setError}
          restart={restart}
          contexts={contexts}
        />
      </form>
    </dialog>
  );
}
