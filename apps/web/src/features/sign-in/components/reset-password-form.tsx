import { type FormEvent, useRef, useState } from "react";
import { AuthField } from "@/features/sign-in/components/auth-controls";
import {
  type AuthFieldError,
  confirmError,
  fill,
  newPasswordError,
} from "@/shared/utils/auth-rules";
import { AlertIcon } from "@/shared/components/sign-in-icons";
import { resetPassword } from "@/shared/session/account";
import {
  type AuthText,
  type ButtonState,
  shake,
  focusFirstInvalid,
  useFieldDisplay,
  SubmitButton,
  type PasswordHandlers,
  StrengthMeter,
} from "./form-basics";
import { ViewFrame } from "./view-frame";

type ResetField = "password" | "confirm";
export type ResetDraft = Record<ResetField, string>;
export const EMPTY_RESET: ResetDraft = { password: "", confirm: "" };

/**
 * Forgot password, 3 ("reset-new · Create a new password"): the new password twice, with the
 * sign-up's rules and strength meter. Saving sends the code with it (POST /auth/reset-password).
 */
export function ResetPasswordForm({
  t,
  email,
  code,
  onChanged,
  onRefused,
  draft,
  onDraft,
  onPasswordFocus,
  onPasswordBlur,
}: PasswordHandlers & {
  t: AuthText;
  email: string;
  code: string;
  onChanged: (button: HTMLElement | null) => void;
  onRefused: () => void;
  /** The new password, kept by the page: a refused code goes back to the boxes, and the
   *  password typed here is still in place after the code is fixed. */
  draft: ResetDraft;
  onDraft: (change: Partial<ResetDraft>) => void;
}) {
  const f = t.forgot;
  const formRef = useRef<HTMLFormElement>(null);
  const { password, confirm } = draft;
  const [state, setState] = useState<ButtonState>("idle");
  const [problem, setProblem] = useState<string>();
  const [fixAlert, setFixAlert] = useState("");
  // Fields that come back filled (after a refused code) show their state at once.
  const display = useFieldDisplay<ResetField>(
    (["password", "confirm"] as const).filter((field) => draft[field]),
  );
  const errors: Record<ResetField, AuthFieldError | undefined> = {
    password: newPasswordError(password),
    confirm: confirmError(confirm, password),
  };
  const errorText = (field: ResetField, live = false) =>
    display.shows(field, live) && errors[field] ? t.errors[errors[field]!] : undefined;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (state !== "idle") return;
    display.setSubmitted(true);
    setProblem(undefined);
    setFixAlert("");
    if (errors.password || errors.confirm) {
      shake(formRef.current);
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      requestAnimationFrame(() => setFixAlert(t.fixErrors));
      return;
    }
    setState("loading");
    const result = await resetPassword(email, code, password);
    if (result === "changed") {
      setState("success");
      return onChanged(formRef.current?.querySelector(".auth-submit") ?? null);
    }
    setState("idle");
    if (result === "refused") return onRefused();
    setProblem(result === "rate-limited" ? t.tooManyTries : t.serverError);
  }

  return (
    <ViewFrame title={f.newTitle} sub={fill(f.newFor, { email: `⁨${email}⁩` })}>
      <form
        ref={formRef}
        className="auth-form"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        {/* Lets password managers know which account the new password belongs to. */}
        <input
          type="email"
          className="sr-only"
          autoComplete="username"
          value={email}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
        />
        <AuthField
          id="reset-password"
          label={f.newPassword}
          type="password"
          value={password}
          onChange={(value) => {
            onDraft({ password: value });
            display.touch("password");
            onPasswordFocus();
          }}
          onFocus={onPasswordFocus}
          onBlur={(event) => {
            display.blur("password");
            onPasswordBlur(event);
          }}
          placeholder={t.passwordPlaceholder}
          autoComplete="new-password"
          error={errorText("password")}
          showLabel={t.showPassword}
          hideLabel={t.hidePassword}
          extraDescriptionId="reset-strength"
        >
          <StrengthMeter id="reset-strength" t={t} password={password} error={errors.password} />
        </AuthField>
        <AuthField
          id="reset-confirm"
          label={f.confirmNew}
          type="password"
          value={confirm}
          onChange={(value) => {
            onDraft({ confirm: value });
            display.touch("confirm");
            onPasswordFocus();
          }}
          onFocus={onPasswordFocus}
          onBlur={(event) => {
            display.blur("confirm");
            onPasswordBlur(event);
          }}
          placeholder={t.confirmPlaceholder}
          autoComplete="new-password"
          error={errorText("confirm", true)}
          ok={display.isTouched("confirm") && !errors.confirm ? t.confirmOk : undefined}
          showLabel={t.showPassword}
          hideLabel={t.hidePassword}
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
        <SubmitButton state={state} idle={f.save} loading={t.loading} done={t.done} />
      </form>
    </ViewFrame>
  );
}
