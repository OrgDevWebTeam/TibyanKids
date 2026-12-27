import { Button } from "@tibyan/ui";
import { type CSSProperties, type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { checkWithGoogle, getFamilyAccount, type GoogleCheck } from "@/shared/utils/family-account";
import { googleClientId } from "@/shared/api/google-identity";
import { EyeIcon, EyeOffIcon } from "@/shared/components/sign-in-icons";
import { useGoogleButton } from "@/shared/hooks/use-google-button";
import { type AgeBand } from "@/shared/api/children-api";
import {
  afterWrong,
  checkParentPassword,
  GATE_TRIES,
  lockedFrom,
  lockTime,
  readGate,
  saveGate,
} from "@/features/child/utils/parent-gate";
import { childPage } from "@/shared/utils/child-address";
import {
  CheckIcon,
  CircleAlertIcon,
  ClockIcon,
  CloseIcon,
  LockIcon,
  UnlockIcon,
} from "@/shared/components/dashboard-icons";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { clearActiveChild, getSession } from "@/shared/session/session-store";

/** How long "Unlocked!" shows before the parent's dashboard opens. */
const OPENING_MS = 1000;

/** How long Google's button may take before the pop-up says that it cannot be used. */
const GOOGLE_WAIT_MS = 8000;

type Status = "typing" | "checking" | "wrong" | "failed" | "locked" | "success";

/** How long the gate stays locked, in milliseconds; 0 when it is open. */
function lockLeft(): number {
  const now = Date.now();
  return Math.max(0, readGate(now).lockedUntil - now);
}

/** The field and the buttons are 44px tall for ages 12–14 (the design's Age mode), 56 for the rest. */
const OLDER_CONTROLS = { "--tibyan-control-height": "2.75rem" } as CSSProperties;

type ParentGateDialogProps = {
  childId: string;
  ageBand?: AgeBand;
  /** The pop-up closed and the child stays: the page takes it off, with what was typed. */
  onClose: () => void;
};

/**
 * "Return to Dashboard" (CW/Parent gate dialog, Figma "Child World · 6–8", section 0l): a grown-up
 * types the password of the parent's account to leave the child's world, from the child's menu or
 * from the logo of the PIN page. Cancel, ✕ and Escape keep
 * the child where they are. Tab goes field, eye, Cancel, Confirm, ✕, so ✕ comes last in the page.
 * On a phone (size Compact) the title sits beside the badge, and the lock hides the texts around
 * the field, so that everything fits a phone held sideways.
 * Not in the design: the message for a check that could not be made (no connection), and Google's
 * button in place of the password for a parent who signed up with Google and has none (Osama,
 * 17/12). Only for them: on a shared device the button may need one press, so it is a weaker gate.
 */
export function ParentGateDialog({ childId, ageBand, onClose }: ParentGateDialogProps) {
  const { dict, locale } = useI18n();
  const t = dict.parentGate;
  const navigate = useNavigate();
  const ids = { title: useId(), body: useId(), field: useId(), note: useId() };
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [lockMs, setLockMs] = useState(() => lockLeft());
  const [status, setStatus] = useState<Status>(lockMs > 0 ? "locked" : "typing");
  const [left, setLeft] = useState(GATE_TRIES);
  const [byGoogle, setByGoogle] = useState(false);
  const locked = status === "locked";
  const success = status === "success";
  const lockShown = locked && !byGoogle;
  const still = locked || success || status === "checking";

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  useEffect(() => {
    if (!locked) return;
    const timer = window.setInterval(() => {
      const remaining = lockLeft();
      setLockMs(remaining);
      if (remaining === 0) setStatus("typing");
    }, 250);
    return () => window.clearInterval(timer);
  }, [locked]);

  // The field was cleared, or is open again after the lock: the grown-up types on.
  useEffect(() => {
    if (status === "wrong" || status === "typing") field.current?.focus();
  }, [status]);

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => {
      clearActiveChild();
      void navigate(childPage(locale, "", childId), { replace: true });
    }, OPENING_MS);
    return () => window.clearTimeout(timer);
  }, [success, childId, locale, navigate]);

  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let isCurrent = true;
    void Promise.all([googleClientId(), getFamilyAccount(session.token)]).then(
      ([clientId, result]) => {
        if (isCurrent && clientId && result.ok && result.data.passwordUnset) setByGoogle(true);
      },
    );
    return () => {
      isCurrent = false;
    };
  }, []);

  function lock() {
    const state = lockedFrom(Date.now());
    saveGate(state);
    setLockMs(state.lockedUntil - Date.now());
    setStatus("locked");
  }

  function accept() {
    saveGate({ wrong: 0, lockedUntil: 0 });
    setStatus("success");
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    const session = getSession();
    if (still || !password || session.status !== "signed-in") return;
    setStatus("checking");
    const result = await checkParentPassword(session.email, password);
    // Counted even when the pop-up was closed meanwhile; the rest then changes nothing.
    const state = result === "wrong" ? afterWrong(readGate(Date.now()), Date.now()) : undefined;
    if (state) saveGate(state);
    if (result === "accepted") {
      accept();
      return;
    }
    if (result === "failed") {
      setStatus("failed");
      return;
    }
    setPassword("");
    if (!state || state.lockedUntil > 0) {
      lock();
      return;
    }
    setLeft(GATE_TRIES - state.wrong);
    setStatus("wrong");
  }

  const close = () => dialog.current?.close();
  const error =
    status === "wrong" ? plural(locale, left, t.wrong) : status === "failed" ? t.failed : "";
  const badge = lockShown
    ? { Icon: ClockIcon, look: "bg-warning-tint text-warning" }
    : success
      ? { Icon: UnlockIcon, look: "bg-success-tint text-success" }
      : { Icon: LockIcon, look: "bg-surface-muted text-ink" };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby={ids.title}
      aria-describedby={ids.body}
      style={ageBand === "12-14" ? OLDER_CONTROLS : undefined}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[min(27.5rem,calc(100%-2rem))] overflow-y-auto rounded-dialog border-0 bg-surface p-0 text-ink shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_4px_12px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] backdrop:bg-[rgb(5_3_19/0.8)] motion-safe:open:animate-dialog-in motion-reduce:open:animate-fade-in tablet:w-[min(30rem,calc(100%-2rem))]"
    >
      <form
        noValidate
        onSubmit={(event) => void confirm(event)}
        className="relative flex flex-col gap-3 px-5 py-4 tablet:gap-4 tablet:p-6"
      >
        {/* The end padding keeps the texts clear of ✕ on a phone. */}
        <div
          className={`flex gap-3 pe-14 tablet:flex-col tablet:items-start tablet:gap-4 tablet:pe-0 ${
            lockShown ? "items-center" : "items-start"
          }`}
        >
          <span
            aria-hidden="true"
            className={`grid size-12 shrink-0 place-items-center rounded-full tablet:size-16 ${badge.look}`}
          >
            <badge.Icon className="size-6 tablet:size-8" />
          </span>
          <div
            className="flex min-w-0 flex-col gap-0.5 tablet:gap-2"
            role={success ? "status" : undefined}
          >
            <h2
              id={ids.title}
              className="text-lg leading-6 font-bold rtl:leading-7 tablet:text-xl tablet:leading-7 tablet:rtl:leading-8"
            >
              {success ? t.unlocked : t.title}
            </h2>
            <p
              id={ids.body}
              className={`text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6 tablet:text-base tablet:leading-6 tablet:rtl:leading-7 ${
                lockShown ? "hidden tablet:block" : ""
              }`}
            >
              {success ? t.taking : byGoogle ? t.google.body : t.body}
            </p>
          </div>
        </div>

        {lockShown && (
          <div className="flex gap-3 rounded-[14px] border border-s-4 border-warning-fill p-4">
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-full bg-warning-fill text-on-fill"
            >
              <ClockIcon className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col gap-1 leading-6 rtl:leading-7">
              <strong role="alert" className="leading-5 text-warning">
                {t.tooMany}
              </strong>
              {/* Not read out every second: the line above says it once. */}
              <span role="timer" className="font-medium">
                {t.tryAgainIn.split("{time}")[0]}
                <bdi dir="ltr" className="tabular-nums">
                  {lockTime(lockMs)}
                </bdi>
                {t.tryAgainIn.split("{time}")[1]}
              </span>
            </div>
          </div>
        )}

        {byGoogle ? (
          !success && <GoogleGate onAccepted={accept} />
        ) : (
          <div className="flex flex-col gap-2">
            <label htmlFor={ids.field} className="leading-6 font-bold">
              {t.label}
            </label>
            <div
              className={`flex h-control items-center rounded-control border-2 ps-4 pe-1 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus ${
                locked ? "bg-[var(--tibyan-sunken)]" : "bg-surface"
              } ${error ? "border-danger" : "border-control focus-within:border-primary"}`}
            >
              <input
                ref={field}
                id={ids.field}
                type={shown ? "text" : "password"}
                dir={password ? "ltr" : undefined}
                // Never filled in by the browser: the child would only have to press Confirm.
                autoComplete="new-password"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={t.placeholder}
                value={password}
                disabled={locked || success}
                readOnly={status === "checking"}
                aria-invalid={error ? true : undefined}
                aria-describedby={ids.note}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (status === "wrong" || status === "failed") setStatus("typing");
                }}
                className="min-w-0 flex-1 bg-transparent leading-6 font-medium placeholder:text-ink-muted focus:outline-none disabled:placeholder:text-ink-disabled"
              />
              <button
                type="button"
                aria-controls={ids.field}
                aria-pressed={shown}
                aria-label={shown ? dict.auth.hidePassword : dict.auth.showPassword}
                disabled={locked || success}
                onClick={() => setShown((value) => !value)}
                className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted focus-visible:outline-3 focus-visible:outline-focus"
              >
                {shown ? <EyeOffIcon className="size-5" /> : <EyeIcon className="size-5" />}
              </button>
            </div>
            <p
              id={ids.note}
              aria-live="polite"
              className={`items-center gap-1.5 text-caption font-medium ${
                lockShown ? "hidden tablet:flex" : "flex"
              } ${error ? "text-danger" : locked ? "text-ink-disabled" : "text-ink-muted"}`}
            >
              {error && <CircleAlertIcon className="size-4 shrink-0" />}
              {error || t.hint}
            </p>
          </div>
        )}

        <div className="flex justify-end gap-3">
          {success ? (
            <span className="inline-flex min-h-control items-center gap-2 rounded-button bg-success px-6 font-bold text-on-primary shadow-[inset_0_-4px_0_var(--tibyan-success-edge)]">
              <CheckIcon className="size-5" />
              {t.opening}
            </span>
          ) : (
            <>
              <Button variant="ghost" onClick={close}>
                {t.cancel}
              </Button>
              {!byGoogle && (
                <Button
                  type="submit"
                  loading={status === "checking"}
                  disabled={locked || password === ""}
                >
                  {t.confirm}
                </Button>
              )}
            </>
          )}
        </div>

        <button
          type="button"
          aria-label={dict.childMode.close}
          onClick={close}
          className="absolute end-5 top-4 grid size-11 place-items-center rounded-full text-[#c1baff] hover:bg-surface-muted focus-visible:outline-3 focus-visible:outline-focus tablet:end-6 tablet:top-6 tablet:size-14"
        >
          <CloseIcon className="size-6" />
        </button>
      </form>
    </dialog>
  );
}

/** Google's own button: picking the parent's account is the confirmation, with no Confirm after it. */
function GoogleGate({ onAccepted }: { onAccepted: () => void }) {
  const t = useI18n().dict.parentGate;
  const [problem, setProblem] = useState<Exclude<GoogleCheck, "accepted">>();
  const { holder, isReady } = useGoogleButton((credential) => void check(credential));
  const [slow, setSlow] = useState(false);

  // The script has no answer of its own when it is blocked, so say so after a while.
  useEffect(() => {
    if (isReady) return;
    const timer = window.setTimeout(() => setSlow(true), GOOGLE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [isReady]);

  async function check(credential: string) {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setProblem(undefined);
    const result = await checkWithGoogle(session.token, credential);
    if (result === "accepted") onAccepted();
    else setProblem(result);
  }

  const error = problem ? t.google[problem] : !isReady && slow ? t.google.unavailable : "";
  return (
    <div className="flex flex-col gap-2">
      {/* Google's frame is light: the same scheme keeps the browser from painting a box behind it. */}
      <div ref={holder} className="flex justify-center scheme-light empty:hidden" />
      <p
        aria-live="polite"
        className={`flex items-center gap-1.5 text-caption font-medium empty:hidden ${
          error ? "text-danger" : "text-ink-muted"
        }`}
      >
        {error && <CircleAlertIcon className="size-4 shrink-0" />}
        {error || (isReady ? "" : t.google.loading)}
      </p>
    </div>
  );
}
