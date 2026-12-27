import { Button } from "@tibyan/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { CodeBoxes } from "@/shared/components/code-boxes";
import { fill } from "@/shared/utils/auth-rules";
import { MailIcon, ClockIcon, RotateIcon, AlertIcon } from "@/shared/components/sign-in-icons";
import { requestPasswordReset, RESET_CODE_LENGTH } from "@/shared/session/account";
import type { AuthText } from "./form-basics";
import { RESEND_MS } from "./email-code-form";
import { ViewFrame } from "./view-frame";

/**
 * Forgot password, 2 ("forgot-sent · Check your email", with the API's code in place of the
 * link): the six digits from the email. They are only checked with the new password, so
 * "Continue" moves on once all six are typed, and a refused code comes back here.
 */
export function ResetCodeForm({
  t,
  email,
  digits,
  onDigits,
  refused,
  resendNow,
  onEdit,
  onContinue,
  onChangeEmail,
  onAnnounce,
}: {
  t: AuthText;
  email: string;
  digits: string[];
  onDigits: (update: (current: string[]) => string[]) => void;
  /** The API refused the code with the new password: a new one may be needed. */
  refused: boolean;
  /** No code was just sent from here, so a new one can be asked for at once. */
  resendNow: boolean;
  onEdit: () => void;
  onContinue: () => void;
  onChangeEmail: () => void;
  onAnnounce: (text: string) => void;
}) {
  const f = t.forgot;
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const [deadline, setDeadline] = useState(
    () => Date.now() + (refused || resendNow ? 0 : RESEND_MS),
  );
  const [now, setNow] = useState(() => Date.now());
  const [resending, setResending] = useState(false);
  const [problem, setProblem] = useState<string>();
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  const waiting = left > 0;
  const complete = digits.every(Boolean);
  const boxLabels = useMemo(
    () => digits.map((_, index) => fill(f.codeDigit, { n: String(index + 1) })),
    [digits, f.codeDigit],
  );

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [deadline, waiting]);

  // A refused code: the keyboard goes back to the first box.
  useEffect(() => {
    if (refused) boxes.current[0]?.focus();
  }, [refused]);

  async function resend() {
    if (waiting || resending) return;
    setResending(true);
    setProblem(undefined);
    const sent = await requestPasswordReset(email);
    setResending(false);
    if (sent !== "sent")
      return setProblem(sent === "rate-limited" ? t.tooManyTries : t.serverError);
    onDigits(() => Array<string>(RESET_CODE_LENGTH).fill(""));
    onEdit();
    setDeadline(Date.now() + RESEND_MS);
    setNow(Date.now());
    onAnnounce(t.codeResent);
    boxes.current[0]?.focus();
  }

  return (
    <ViewFrame
      title={f.sentTitle}
      sub={f.sentSub}
      badge={
        <span className="auth-badge" data-tone="brand" aria-hidden="true">
          <MailIcon />
        </span>
      }
    >
      <p className="auth-view-sub auth-address" dir="ltr">
        {email}
      </p>
      <p className="auth-view-sub">{f.sentNote}</p>
      <form
        className="auth-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (complete) onContinue();
        }}
      >
        <div className="auth-code">
          <CodeBoxes
            digits={digits}
            onDigits={onDigits}
            onEdit={() => {
              onEdit();
              setProblem(undefined);
            }}
            boxes={boxes}
            groupLabel={f.codeAria}
            boxLabels={boxLabels}
            describedBy="reset-code-msg"
            invalid={refused}
          />
          <p
            id="reset-code-msg"
            className="auth-msg auth-code-msg"
            data-tone={refused ? "error" : undefined}
            aria-live="polite"
          >
            {refused && <AlertIcon />}
            <span>{refused ? f.codeRefused : f.codeHint}</span>
          </p>
        </div>
        {problem && (
          <p className="auth-msg auth-form-problem" data-tone="error" role="alert">
            <AlertIcon />
            <span>{problem}</span>
          </p>
        )}
        <Button type="submit" fullWidth className="auth-submit" disabled={!complete}>
          {t.continue}
        </Button>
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
