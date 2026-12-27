import type { RefObject, Dispatch, SetStateAction, ReactNode } from "react";
import { Button, AlertBanner, CloseIcon } from "@tibyan/ui";
import { useI18n } from "@/shared/i18n/locale-data";

type ReauthTitleProps = {
  receipt: Receipt | undefined;
  error: string;
  expired: boolean;
  failure: string;
  Icon: ({ className }: { className: string }) => ReactNode;
  busy: boolean;
  dismiss: () => void;
};

/** The dialog's title, or that it worked. */
export function ReauthTitle({
  receipt,
  error,
  expired,
  failure,
  Icon,
  busy,
  dismiss,
}: ReauthTitleProps) {
  const { dict } = useI18n();
  const t = dict.admin.reauth;
  return (
    <header className="flex items-center gap-3">
      <span
        className={
          "rounded-full p-3 " +
          (receipt
            ? "bg-success-tint text-success"
            : error || expired || failure
              ? "bg-danger-tint text-danger"
              : "bg-secondary text-primary")
        }
      >
        <Icon className="size-6" />
      </span>
      <div className="grow">
        <h2 id="reauth-title" className="text-xl font-bold">
          {receipt ? t.success : t.title}
        </h2>
        <p className="text-ink-muted">{t.subtitle}</p>
      </div>
      <button
        type="button"
        disabled={busy}
        aria-label={dict.admin.audit.detail.close}
        onClick={dismiss}
      >
        <CloseIcon className="size-5" />
      </button>
    </header>
  );
}

type ReauthPasswordProps = {
  riskTitle: string | undefined;
  risk: ReactNode;
  error: string;
  input: RefObject<HTMLInputElement | null>;
  visible: boolean;
  busy: boolean;
  contexts: Context[];
  show: Dispatch<SetStateAction<boolean>>;
  Eye: ({ className }: { className: string }) => ReactNode;
};

/** The risk, and the admin's password. */
export function ReauthPassword({
  riskTitle,
  risk,
  error,
  input,
  visible,
  busy,
  contexts,
  show,
  Eye,
}: ReauthPasswordProps) {
  const { dict } = useI18n();
  const t = dict.admin.reauth;
  return (
    <>
      <AlertBanner tone="warning" title={riskTitle ?? t.risk}>
        {risk}
      </AlertBanner>
      <div>
        <label htmlFor="reauth-secret" className="font-bold">
          {t.your}
        </label>
        <div
          className={
            "mt-2 flex items-center rounded-control border pe-3 focus-within:ring-2 " +
            (error ? "border-danger" : "border-ink-muted")
          }
        >
          <input
            id="reauth-secret"
            ref={input}
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            required
            disabled={busy || !contexts.length}
            aria-invalid={!!error}
            aria-describedby="reauth-error"
            maxLength={72}
            className="min-w-0 grow bg-transparent p-3 outline-none"
          />
          <button
            type="button"
            disabled={busy}
            aria-label={visible ? t.hide : t.show}
            onClick={() => show(!visible)}
          >
            <Eye className="size-5" />
          </button>
        </div>
        <p id="reauth-error" role="alert" className="text-danger">
          {error}
        </p>
      </div>
    </>
  );
}

type ReauthButtonsProps = {
  receipt: Receipt | undefined;
  failure: string;
  dismiss: () => void;
  busy: boolean;
  expired: boolean;
  setContexts: Dispatch<SetStateAction<Context[]>>;
  setDeadline: Dispatch<SetStateAction<number>>;
  expire: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
  restart: Dispatch<SetStateAction<number>>;
  contexts: Context[];
};

/** The buttons, by where the dialog is. */
export function ReauthButtons({
  receipt,
  failure,
  dismiss,
  busy,
  expired,
  setContexts,
  setDeadline,
  expire,
  setError,
  restart,
  contexts,
}: ReauthButtonsProps) {
  const { dict } = useI18n();
  const t = dict.admin.reauth;
  const c = dict.admin.customers;
  return (
    <footer className="flex flex-wrap justify-end gap-3">
      {receipt || failure ? (
        <Button type="button" onClick={dismiss}>
          {t.done}
        </Button>
      ) : (
        <>
          <Button type="button" variant="ghost" disabled={busy} onClick={dismiss}>
            {c.cancel}
          </Button>
          {expired ? (
            <Button
              type="button"
              onClick={() => {
                setContexts([]);
                setDeadline(0);
                expire(false);
                setError("");
                restart((n) => n + 1);
              }}
            >
              {t.restart}
            </Button>
          ) : (
            <Button type="submit" disabled={busy || !contexts.length}>
              {busy ? (
                <>
                  <span className="size-4 animate-spin rounded-full border-2 border-t-transparent" />
                  {t.busy}
                </>
              ) : (
                <>
                  <ShieldCheckIcon className="size-5" />
                  {t.apply}
                </>
              )}
            </Button>
          )}
        </>
      )}
    </footer>
  );
}

export const ShieldCheckIcon = glyph("M12 2L21 6V12Q21 18 12 22Q3 18 3 12V6Z M8 12L11 15L16 9");

export type Receipt = {
  auditId?: string;
  auditedAt?: string;
  sessionsRevoked?: boolean;
  codeSent?: boolean;
  truncated?: boolean;
};

export type Context = { confirmationId: string; remainingMs: number };

/** Makes an icon from the path of its drawing. */
export function glyph(d: string) {
  return function Icon({ className }: { className: string }) {
    return (
      <svg
        className={className}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d={d} />
      </svg>
    );
  };
}
