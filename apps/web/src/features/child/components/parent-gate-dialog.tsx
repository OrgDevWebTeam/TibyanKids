import { type CSSProperties, type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { checkWithGoogle, getFamilyAccount, type GoogleCheck } from "@/shared/utils/family-account";
import { googleClientId } from "@/shared/api/google-identity";
import { useGoogleButton } from "@/shared/hooks/use-google-button";
import type { AgeBand } from "@/shared/api/children-api";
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
  CircleAlertIcon,
  ClockIcon,
  CloseIcon,
  LockIcon,
  UnlockIcon,
} from "@/shared/components/dashboard-icons";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession, takeBack } from "@/shared/session/session-store";
import {
  GateTitle,
  GatePassword,
  GateButtons,
  type Status,
  type GateWords,
} from "./parent-gate-parts";

/** How long "Unlocked!" shows before the parent's dashboard opens. */
const OPENING_MS = 1000;

/** How long Google's button may take before the pop-up says that it cannot be used. */
const GOOGLE_WAIT_MS = 8000;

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
  /**
   * Another use of the gate: once the parent is checked, this runs in place of leaving for the
   * dashboard ("Forgot your PIN?", 2026-12-30).
   */
  onPassed?: () => void;
  words?: GateWords;
};

/** Asks for the parent's password before leaving the child's pages. */
export function ParentGateDialog({
  childId,
  ageBand,
  onClose,
  onPassed,
  words,
}: ParentGateDialogProps) {
  // Google's button only for a parent without a password: on a shared device it is a weaker gate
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
      if (onPassed) return onPassed();
      takeBack();
      void navigate(childPage(locale, "", childId), { replace: true });
    }, OPENING_MS);
    return () => window.clearTimeout(timer);
  }, [success, childId, locale, navigate, onPassed]);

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
        <GateTitle
          lockShown={lockShown}
          badge={badge}
          success={success}
          ids={ids}
          byGoogle={byGoogle}
          words={words}
        />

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
          <GatePassword
            ids={ids}
            locked={locked}
            error={error}
            field={field}
            shown={shown}
            password={password}
            success={success}
            status={status}
            setPassword={setPassword}
            setStatus={setStatus}
            setShown={setShown}
            lockShown={lockShown}
          />
        )}

        <GateButtons
          success={success}
          close={close}
          byGoogle={byGoogle}
          status={status}
          locked={locked}
          password={password}
        />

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
