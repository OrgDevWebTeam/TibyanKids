import { type FormEvent, useEffect, useRef, useState } from "react";
import { CodeBoxes } from "@/shared/components/code-boxes";
import { fill } from "@/shared/utils/auth-rules";
import { ClockIcon, MailCheckIcon, RotateIcon, AlertIcon } from "@/shared/components/sign-in-icons";
import {
  EMAIL_CODE_LENGTH,
  type EmailCodeProblem,
  type EmailCodeResend,
  resendEmailCode,
  verifyEmailCode,
} from "@/shared/session/account";
import { type AuthText, type ButtonState, CodeMessage, shake, SubmitButton } from "./form-basics";
import { ViewFrame } from "./view-frame";

/** How long before a new code may be asked for, as in the design (30 s). */
export const RESEND_MS = 30_000;

type EmailCodeProps = {
  t: AuthText;
  /** The address the code went to, and the new account's token to check it with. */
  email: string;
  token: string;
  /** What came of the last code. If it was not sent, the screen says why and offers a new one at once. */
  lastCode: EmailCodeResend;
  onResent: () => void;
  onVerified: (button: HTMLElement | null) => void;
  onChangeEmail: () => void;
  onAnnounce: (text: string) => void;
};

/** G04 — the code emailed at sign-up. */
export function EmailCodeForm({
  t,
  email,
  token,
  lastCode,
  onResent,
  onVerified,
  onChangeEmail,
  onAnnounce,
}: EmailCodeProps) {
  // A new code after 30 seconds, or at once when the API refuses the code
  const formRef = useRef<HTMLFormElement>(null);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const [digits, setDigits] = useState<string[]>(() => Array<string>(EMAIL_CODE_LENGTH).fill(""));
  const [state, setState] = useState<ButtonState>("idle");
  // The code's problem, under the boxes in place of the hint.
  const [codeError, setCodeError] = useState<"wrong" | "locked" | "expired">();
  const wrong = codeError !== undefined;
  // A refused code cannot be tried again; a new one is needed.
  const refused = codeError === "locked" || codeError === "expired";
  const [problem, setProblem] = useState<EmailCodeProblem | undefined>(
    lastCode === "sent" || lastCode === "verified" ? undefined : lastCode,
  );
  const [resent, setResent] = useState(false);
  const [deadline, setDeadline] = useState(
    () => Date.now() + (lastCode === "sent" ? RESEND_MS : 0),
  );
  const [now, setNow] = useState(() => Date.now());
  const [resending, setResending] = useState(false);
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  const waiting = left > 0;
  const complete = digits.every(Boolean);

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [deadline, waiting]);

  // When the wait is over, screen readers hear that a new code can be asked for.
  const waited = useRef(waiting);
  const announce = useRef(onAnnounce);
  announce.current = onAnnounce;
  useEffect(() => {
    if (waited.current && !waiting) announce.current(t.codeAvailable);
    waited.current = waiting;
  }, [waiting, t.codeAvailable]);

  // Typing again drops the line under the boxes; a refused code stays refused until a new one comes.
  function edited() {
    setCodeError((current) => (current === "wrong" ? undefined : current));
    setProblem(undefined);
    setResent(false);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (state !== "idle" || !complete || refused) return;
    setProblem(undefined);
    setState("loading");
    const result = await verifyEmailCode(token, digits.join(""));
    if (result === "verified") {
      setState("success");
      onVerified(formRef.current?.querySelector(".auth-submit") ?? null);
      return;
    }
    setState("idle");
    if (result === "failed" || result === "rate-limited") return setProblem(result);
    setCodeError(result);
    shake(formRef.current);
    if (result === "wrong") {
      requestAnimationFrame(() => boxes.current[0]?.focus());
    } else {
      // Nothing to wait for: a new code is the only way on.
      setDeadline(Date.now());
      setNow(Date.now());
    }
  }

  async function resend() {
    if (waiting || resending) return;
    setResending(true);
    setProblem(undefined);
    setResent(false);
    const result = await resendEmailCode(token);
    setResending(false);
    if (result === "verified") return onVerified(null);
    if (result !== "sent") return setProblem(result);
    setDigits(Array<string>(EMAIL_CODE_LENGTH).fill(""));
    setCodeError(undefined);
    setDeadline(Date.now() + RESEND_MS);
    setNow(Date.now());
    setResent(true);
    onResent();
    boxes.current[0]?.focus();
  }

  const codeErrors = {
    wrong: t.codeIncorrect,
    locked: t.codeLocked,
    expired: t.codeExpired,
  };
  const problems: Record<EmailCodeProblem, string> = {
    "rate-limited": t.tooManyTries,
    unsent: t.codeUnsent,
    failed: t.serverError,
  };

  return (
    <ViewFrame
      title={t.verifyTitle}
      sub={t.codeSub}
      badge={
        <span className="auth-badge" data-tone="brand" aria-hidden="true">
          <MailCheckIcon />
        </span>
      }
    >
      <p className="auth-view-sub auth-address" dir="ltr">
        {email}
      </p>
      <form
        ref={formRef}
        className="auth-form"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        <div className="auth-code">
          <CodeBoxes
            digits={digits}
            onDigits={setDigits}
            onEdit={edited}
            boxes={boxes}
            groupLabel={t.codeAria}
            boxLabels={t.codeDigits}
            describedBy="code-msg"
            invalid={wrong}
          />
          <CodeMessage
            id="code-msg"
            hint={t.codeHint}
            error={codeError && codeErrors[codeError]}
            resent={resent ? t.codeResent : undefined}
          />
        </div>
        {problem && (
          <p className="auth-msg auth-form-problem" data-tone="error" role="alert">
            <AlertIcon />
            <span>{problems[problem]}</span>
          </p>
        )}
        <SubmitButton
          state={state}
          idle={t.verifyEmailButton}
          loading={t.verifying}
          done={t.done}
          disabled={!complete || refused}
        />
      </form>
      <div className="auth-resend">
        <button
          type="button"
          className="auth-resend-button"
          data-ready={waiting ? undefined : "true"}
          disabled={waiting || resending}
          onClick={() => void resend()}
        >
          {waiting ? <ClockIcon /> : <RotateIcon />}
          <span>{waiting ? fill(t.resendCodeIn, { s: String(left) }) : t.resendCode}</span>
        </button>
      </div>
      <button type="button" className="auth-link auth-center" onClick={onChangeEmail}>
        {t.changeEmail}
      </button>
    </ViewFrame>
  );
}
