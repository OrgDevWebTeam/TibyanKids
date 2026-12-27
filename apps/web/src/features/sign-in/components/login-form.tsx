import { type FormEvent, useRef, useState } from "react";
import { Link } from "react-router";
import { AuthCheckbox, AuthField } from "@/features/sign-in/components/auth-controls";
import { emailError, passwordError } from "@/shared/utils/auth-rules";
import { AlertIcon } from "@/shared/components/sign-in-icons";
import type { SavedAccount } from "@/shared/utils/saved-accounts";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  resendEmailCode,
  logIn,
  type SignedInAccount,
  type TwoStep,
  closedAccount,
  unverifiedAccount,
} from "@/shared/session/account";
import {
  type AuthText,
  type ButtonState,
  shake,
  focusFirstInvalid,
  useFieldDisplay,
  SubmitButton,
  Avatar,
  type PasswordHandlers,
} from "./form-basics";

type LoginFormProps = PasswordHandlers & {
  t: AuthText;
  /** The saved account picked on this device, or none for the email field. */
  account?: SavedAccount;
  hasSavedAccounts: boolean;
  remember: boolean;
  onRememberChange: (remember: boolean) => void;
  /** The plan chosen on the landing page, for the links to the page's other screens. */
  planSearch: string;
  onChangeAccount: () => void;
  onSignedIn: (signedIn: SignedInAccount, email: string, button: HTMLElement | null) => void;
  /** The password is right, but the email still waits for its code; `sent` says a new one is on its way. */
  onUnverified: (account: SignedInAccount, email: string, sent: boolean) => void;
  /** An admin with 2-step verification: the password is right, and a code was emailed. */
  onTwoStep: (step: TwoStep, email: string) => void;
};

/** Log in with email and password, or with the password only for a saved account. */
export function LoginForm({
  t,
  account,
  hasSavedAccounts,
  remember,
  onRememberChange,
  planSearch,
  onChangeAccount,
  onSignedIn,
  onUnverified,
  onTwoStep,
  onPasswordFocus,
  onPasswordBlur,
}: LoginFormProps) {
  const { locale } = useI18n();
  const formRef = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState(account?.email ?? "");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<ButtonState>("idle");
  const [problem, setProblem] = useState<string>();
  // "Please check the fields…" is for screen readers only; the fields show their own errors.
  const [fixAlert, setFixAlert] = useState("");
  const display = useFieldDisplay<"email" | "password">();

  const errors = {
    email: account ? undefined : emailError(email),
    password: passwordError(password),
  };
  const errorText = (field: "email" | "password") =>
    display.shows(field) && errors[field] ? t.errors[errors[field]!] : undefined;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (state !== "idle") return;
    display.setSubmitted(true);
    setProblem(undefined);
    setFixAlert("");
    if (errors.email || errors.password) {
      shake(formRef.current);
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      setFixAlert("");
      requestAnimationFrame(() => setFixAlert(t.fixErrors));
      return;
    }
    setState("loading");
    const address = email.trim();
    const result = await logIn(address, password);
    const unverified = unverifiedAccount(result);
    if (unverified) {
      // The code from sign-up has most likely expired (10 minutes), so ask for a new one.
      const sent = await resendEmailCode(unverified.token);
      return onUnverified(unverified, address, sent === "sent");
    }
    if (!result.ok) {
      setState("idle");
      const closed = closedAccount(result.error.code);
      setProblem(
        closed
          ? t.closed[closed]
          : result.error.kind === "unauthorized"
            ? t.wrongCredentials
            : result.error.code === "too_many_codes"
              ? t.adminCode.problems["rate-limited"]
              : result.error.code === "code_not_sent"
                ? t.adminCode.problems.unsent
                : result.error.kind === "rate-limited"
                  ? t.tooManyTries
                  : t.serverError,
      );
      return;
    }
    if ("twoStep" in result.data) return onTwoStep(result.data.twoStep, address);
    setState("success");
    onSignedIn(result.data, address, formRef.current?.querySelector(".auth-submit") ?? null);
  }

  return (
    <form
      ref={formRef}
      className="auth-form"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      {account ? (
        <>
          <div className="auth-chosen" role="group" aria-label={t.selectedAccount}>
            <Avatar account={account} />
            <span className="auth-account-text">
              <span className="auth-account-name">{account.name}</span>
              <span className="auth-account-email" dir="ltr">
                {account.email}
              </span>
            </span>
            <button
              type="button"
              className="auth-link"
              aria-label={t.changeLabel}
              onClick={onChangeAccount}
            >
              {t.change}
            </button>
          </div>
          {/* Lets password managers know which account this password belongs to. */}
          <input
            type="email"
            className="sr-only"
            autoComplete="username"
            value={account.email}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
          />
        </>
      ) : (
        <AuthField
          id="login-email"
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
          error={errorText("email")}
        />
      )}
      <AuthField
        id="login-password"
        label={t.password}
        type="password"
        value={password}
        onChange={(value) => {
          setPassword(value);
          display.touch("password");
          onPasswordFocus();
        }}
        onFocus={onPasswordFocus}
        onBlur={(event) => {
          display.blur("password");
          onPasswordBlur(event);
        }}
        placeholder={t.passwordPlaceholder}
        autoComplete="current-password"
        error={errorText("password")}
        showLabel={t.showPassword}
        hideLabel={t.hidePassword}
      />
      {/* "Forgot password?" at the end of the line, as in the design; "Remember me" (not in the
          design, kept by Osama, 14/12) at its start. */}
      <div className="auth-login-row">
        <AuthCheckbox id="login-remember" checked={remember} onChange={onRememberChange} compact>
          {t.rememberMe}
        </AuthCheckbox>
        <Link
          className="auth-link"
          to={`/${locale}/forgot-password${planSearch}`}
          state={{ email: (account?.email ?? email).trim() }}
        >
          {t.forgotLink}
        </Link>
      </div>
      <p className="sr-only" role="alert">
        {fixAlert}
      </p>
      {problem && (
        <p className="auth-msg auth-form-problem" data-tone="error" role="alert">
          <AlertIcon />
          <span>{problem}</span>
        </p>
      )}
      <SubmitButton state={state} idle={t.loginButton} loading={t.loading} done={t.done} />
      {!account && hasSavedAccounts && (
        <button type="button" className="auth-link auth-center" onClick={onChangeAccount}>
          {t.savedLink}
        </button>
      )}
    </form>
  );
}
