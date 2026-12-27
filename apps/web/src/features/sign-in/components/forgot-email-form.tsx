import { type FormEvent, useRef, useState } from "react";
import { AuthField } from "@/features/sign-in/components/auth-controls";
import { emailError } from "@/shared/utils/auth-rules";
import { KeyIcon, AlertIcon } from "@/shared/components/sign-in-icons";
import { requestPasswordReset } from "@/shared/session/account";
import {
  type AuthText,
  type ButtonState,
  shake,
  focusFirstInvalid,
  useFieldDisplay,
  SubmitButton,
} from "./form-basics";
import { ViewFrame } from "./view-frame";

/**
 * Forgot password, 1 (Figma "Login and sign up", "forgot-email · Reset your password"): the email
 * the code goes to. The API answers the same whether or not it has an account, so the next screen
 * always comes. The design sends a link; the API sends a six-digit code (Osama, 14/12: the API's
 * way), so the words say "code".
 */
export function ForgotEmailForm({
  t,
  initialEmail,
  onSent,
}: {
  t: AuthText;
  initialEmail: string;
  onSent: (email: string) => void;
}) {
  const f = t.forgot;
  const formRef = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState(initialEmail);
  const [state, setState] = useState<ButtonState>("idle");
  const [problem, setProblem] = useState<string>();
  const [fixAlert, setFixAlert] = useState("");
  const display = useFieldDisplay<"email">();
  const error = emailError(email);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (state !== "idle") return;
    display.setSubmitted(true);
    setProblem(undefined);
    setFixAlert("");
    if (error) {
      shake(formRef.current);
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      requestAnimationFrame(() => setFixAlert(t.fixErrors));
      return;
    }
    setState("loading");
    const address = email.trim();
    const sent = await requestPasswordReset(address);
    if (sent === "sent") return onSent(address);
    setState("idle");
    setProblem(sent === "rate-limited" ? t.tooManyTries : t.serverError);
  }

  return (
    <ViewFrame
      title={f.title}
      sub={f.sub}
      badge={
        <span className="auth-badge" data-tone="brand" aria-hidden="true">
          <KeyIcon />
        </span>
      }
    >
      <form
        ref={formRef}
        className="auth-form"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        <AuthField
          id="forgot-email"
          label={t.email}
          type="email"
          value={email}
          onChange={(value) => {
            setEmail(value);
            display.touch("email");
          }}
          onBlur={() => display.blur("email")}
          placeholder={t.emailPlaceholder}
          autoComplete="username"
          error={display.shows("email") && error ? t.errors[error] : undefined}
        />
        <p className="sr-only" role="alert">
          {fixAlert}
        </p>
        {problem && (
          <p className="auth-msg auth-form-problem" data-tone="error" role="alert">
            <AlertIcon />
            <span>{problem}</span>
          </p>
        )}
        <SubmitButton state={state} idle={f.send} loading={t.loading} done={t.done} />
      </form>
    </ViewFrame>
  );
}
