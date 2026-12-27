import { type FormEvent, useEffect, useRef, useState } from "react";
import { AuthCheckbox, AuthField } from "@/features/sign-in/components/auth-controls";
import {
  type AuthFieldError,
  confirmError,
  emailError,
  newPasswordError,
  POLICY_VERSION,
} from "@/shared/utils/auth-rules";
import { ChildConsentLabel } from "@/features/sign-in/components/child-consent-label";
import { AlertIcon } from "@/shared/components/sign-in-icons";
import { changeEmail, register, type SignedInAccount } from "@/shared/session/account";
import {
  type ButtonState,
  shake,
  focusFirstInvalid,
  useFieldDisplay,
  SubmitButton,
  type PasswordHandlers,
  StrengthMeter,
} from "./form-basics";
import type { DraftProps } from "./signup-details-form";

/** An account waiting for its emailed code: new from step 2, or logging in before it was verified. */
export type PendingAccount = {
  token: string;
  email: string;
  name: string;
  signedIn: SignedInAccount;
};

type SignupFormProps = DraftProps &
  PasswordHandlers & {
    /** Set once the account exists: then only its email can change ("Change email"). */
    account?: PendingAccount;
    onRegistered: (signedIn: SignedInAccount, email: string) => void;
    /** The account's email changed; `sent` is false when its new code could not be sent. */
    onEmailChanged: (email: string, sent: boolean) => void;
    /** True while the account is being created or its email changed (the back arrow fades). */
    onBusy: (busy: boolean) => void;
  };

type SignupField = "email" | "password" | "confirm" | "policy" | "childConsent";

/**
 * Sign up, step 2: email, the password twice and the parent's agreement. "Verify" creates the
 * account with the name and country from step 1, then the emailed code is asked for. Back from the
 * code ("Change email"), the account exists: only its email can change (PATCH /auth/email), so the
 * other fields are kept as they were and cannot be edited.
 */
export function SignupAccountForm({
  t,
  draft,
  onDraft,
  account,
  onRegistered,
  onEmailChanged,
  onBusy,
  onPasswordFocus,
  onPasswordBlur,
}: SignupFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const { email, password, confirm, policy, childConsent } = draft;
  const [state, setState] = useState<ButtonState>("idle");
  const busy = useRef(onBusy);
  busy.current = onBusy;
  useEffect(() => busy.current(state === "loading"), [state]);
  const [problem, setProblem] = useState<string>();
  // "Please check the fields…" is for screen readers only; the fields show their own errors.
  const [fixAlert, setFixAlert] = useState("");
  const display = useFieldDisplay<SignupField>();

  const errors: Record<SignupField, AuthFieldError | undefined> = {
    email: emailError(email),
    // Once the account exists only its email can change, so only the email is checked.
    password: account ? undefined : newPasswordError(password),
    confirm: account ? undefined : confirmError(confirm, password),
    policy: account || policy ? undefined : "policyRequired",
    childConsent: account || childConsent ? undefined : "policyRequired",
  };
  const errorText = (field: SignupField, live = false) =>
    display.shows(field, live) && errors[field] ? t.errors[errors[field]!] : undefined;
  // After a log in there is no sign-up draft to show: only the email.
  const emailOnly = Boolean(account) && !password;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (state !== "idle") return;
    display.setSubmitted(true);
    setProblem(undefined);
    setFixAlert("");
    if (Object.values(errors).some(Boolean)) {
      shake(formRef.current);
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      setFixAlert("");
      requestAnimationFrame(() => setFixAlert(t.fixErrors));
      return;
    }
    const address = email.trim();
    if (account) {
      // The same address: back to its code, nothing to send.
      if (address.toLowerCase() === account.email.toLowerCase())
        return onEmailChanged(address, true);
      setState("loading");
      const changed = await changeEmail(account.token, address);
      if (changed === "changed" || changed === "changed-unsent") {
        return onEmailChanged(address, changed === "changed");
      }
      setState("idle");
      setProblem(
        changed === "taken"
          ? t.emailTaken
          : changed === "rate-limited"
            ? t.tooManyTries
            : t.serverError,
      );
      return;
    }
    setState("loading");
    const result = await register({
      name: draft.name.trim(),
      email: address,
      password,
      policyVersion: POLICY_VERSION,
      childConsent: true,
      country: draft.country || undefined,
    });
    if (!result.ok) {
      setState("idle");
      setProblem(
        result.error.kind === "conflict"
          ? t.emailTaken
          : result.error.kind === "rate-limited"
            ? t.tooManyTries
            : t.serverError,
      );
      return;
    }
    onRegistered(result.data, address);
  }

  return (
    <form
      ref={formRef}
      className="auth-form"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      <AuthField
        id="signup-email"
        label={t.email}
        type="email"
        value={email}
        onChange={(value) => {
          onDraft({ email: value });
          display.touch("email");
        }}
        onBlur={() => display.blur("email")}
        placeholder={t.emailPlaceholder}
        autoComplete="email"
        error={errorText("email")}
        ok={display.isTouched("email") && !errors.email ? t.emailOk : undefined}
      />
      {!emailOnly && (
        <>
          <AuthField
            id="signup-password"
            label={t.password}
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
            extraDescriptionId="signup-strength"
            disabled={Boolean(account)}
          >
            <StrengthMeter id="signup-strength" t={t} password={password} error={errors.password} />
          </AuthField>
          <AuthField
            id="signup-confirm"
            label={t.confirm}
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
            disabled={Boolean(account)}
          />
          <AuthCheckbox
            id="signup-policy"
            checked={policy}
            onChange={(checked) => {
              onDraft({ policy: checked });
              display.touch("policy");
            }}
            error={errorText("policy", true) ?? ""}
            disabled={Boolean(account)}
          >
            {t.policy}
          </AuthCheckbox>
          <AuthCheckbox
            id="signup-child-consent"
            checked={childConsent}
            onChange={(checked) => {
              onDraft({ childConsent: checked });
              display.touch("childConsent");
            }}
            error={errorText("childConsent", true) ?? ""}
            disabled={Boolean(account)}
          >
            <ChildConsentLabel />
          </AuthCheckbox>
        </>
      )}
      <p className="sr-only" role="alert">
        {fixAlert}
      </p>
      {problem && (
        <p className="auth-msg auth-form-problem" data-tone="error" role="alert">
          <AlertIcon />
          <span>{problem}</span>
        </p>
      )}
      <SubmitButton state={state} idle={t.verifyButton} loading={t.loading} done={t.done} />
    </form>
  );
}
