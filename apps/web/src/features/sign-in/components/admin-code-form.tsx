import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { CodeBoxes } from "@/shared/components/code-boxes";
import { fill } from "@/shared/utils/auth-rules";
import { MailIcon, ClockIcon, RotateIcon, AlertIcon } from "@/shared/components/sign-in-icons";
import {
  ADMIN_CODE_LENGTH,
  type AdminCodeProblem,
  checkAdminCode,
  resendAdminCode,
  type SignedInAccount,
  type TwoStep,
} from "@/shared/session/account";
import { type AuthText, type ButtonState, SubmitButton } from "./form-basics";
import { RESEND_MS } from "./email-code-form";
import { ViewFrame } from "./view-frame";

/** The second step of an admin's sign-in: the code from the email (docs/contracts/admin-two-step.md). */
export function AdminCodeForm({
  t,
  step,
  onSignedIn,
  onBack,
  onAnnounce,
}: {
  t: AuthText;
  step: TwoStep;
  onSignedIn: (signedIn: SignedInAccount, button: HTMLElement | null) => void;
  onBack: () => void;
  onAnnounce: (text: string) => void;
}) {
  const a = t.adminCode;
  const formRef = useRef<HTMLFormElement>(null);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const empty = () => Array<string>(ADMIN_CODE_LENGTH).fill("");
  const [digits, setDigits] = useState(empty);
  const [state, setState] = useState<ButtonState>("idle");
  const [problem, setProblem] = useState<AdminCodeProblem>();
  const [resending, setResending] = useState(false);
  const [deadline, setDeadline] = useState(() => Date.now() + RESEND_MS);
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  const waiting = left > 0;
  const refused = problem === "wrong" || problem === "expired";
  const boxLabels = useMemo(
    () => empty().map((_, index) => fill(a.digit, { n: String(index + 1) })),
    [a.digit],
  );

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [deadline, waiting]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (state !== "idle" || !digits.every(Boolean)) return;
    setState("loading");
    setProblem(undefined);
    const answer = await checkAdminCode(step.challenge, digits.join(""));
    if (typeof answer !== "string") {
      setState("success");
      return onSignedIn(answer, formRef.current?.querySelector(".auth-submit") ?? null);
    }
    setState("idle");
    setProblem(answer);
    if (answer === "wrong" || answer === "expired") {
      setDigits(empty());
      boxes.current[0]?.focus();
    }
  }

  async function resend() {
    if (waiting || resending || state !== "idle") return;
    setResending(true);
    setProblem(undefined);
    const failed = await resendAdminCode(step.challenge);
    setResending(false);
    if (failed) return setProblem(failed);
    setDigits(empty());
    setDeadline(Date.now() + RESEND_MS);
    setNow(Date.now());
    onAnnounce(t.codeResent);
    boxes.current[0]?.focus();
  }

  return (
    <ViewFrame
      title={a.title}
      sub={a.sub}
      badge={
        <span className="auth-badge" data-tone="brand" aria-hidden="true">
          <MailIcon />
        </span>
      }
    >
      <p className="auth-view-sub auth-address" dir="ltr">
        {step.email}
      </p>
      <p className="auth-view-sub">
        {step.sent ? fill(a.note, { minutes: String(step.minutes) }) : a.testAddress}
      </p>
      <form ref={formRef} className="auth-form" noValidate onSubmit={(e) => void submit(e)}>
        <div className="auth-code">
          <CodeBoxes
            digits={digits}
            onDigits={setDigits}
            onEdit={() => setProblem(undefined)}
            boxes={boxes}
            groupLabel={a.aria}
            boxLabels={boxLabels}
            describedBy="admin-code-msg"
            invalid={refused}
          />
          <p
            id="admin-code-msg"
            className="auth-msg auth-code-msg"
            data-tone={problem ? "error" : undefined}
            aria-live="polite"
          >
            {problem && <AlertIcon />}
            <span>{problem ? a.problems[problem] : t.forgot.codeHint}</span>
          </p>
        </div>
        <SubmitButton
          state={state}
          idle={t.loginButton}
          loading={t.loading}
          done={t.done}
          disabled={!digits.every(Boolean)}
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
      <button type="button" className="auth-link auth-center" onClick={onBack}>
        {a.back}
      </button>
    </ViewFrame>
  );
}
