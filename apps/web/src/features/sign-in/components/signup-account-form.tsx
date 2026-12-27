import { type FormEvent, useEffect, useRef, useState } from "react";
import { AuthField } from "@/features/sign-in/components/auth-controls";
import {
  type AuthFieldError,
  confirmError,
  emailError,
  newPasswordError,
  POLICY_VERSION,
} from "@/shared/utils/auth-rules";
import { AlertIcon } from "@/shared/components/sign-in-icons";
import { changeEmail, register, type SignedInAccount } from "@/shared/session/account";
import {
  type ButtonState,
  shake,
  focusFirstInvalid,
  useFieldDisplay,
  SubmitButton,
  type PasswordHandlers,
} from "./form-basics";
import type { DraftProps } from "./signup-details-form";
import { SignupPassword, type PendingAccount, type SignupField } from "./signup-password";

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

/** Sign up, 2: the email, the password and the consent. */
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
  // Back from the code the account exists: only its email can change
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
        <SignupPassword
          t={t}
          password={password}
          onDraft={onDraft}
          display={display}
          onPasswordFocus={onPasswordFocus}
          onPasswordBlur={onPasswordBlur}
          errorText={errorText}
          account={account}
          errors={errors}
          confirm={confirm}
          policy={policy}
          childConsent={childConsent}
        />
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
