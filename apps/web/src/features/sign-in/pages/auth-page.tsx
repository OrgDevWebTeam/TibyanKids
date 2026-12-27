import "@/shared/styles/auth.css";
import { Button, buttonClasses } from "@tibyan/ui";
import {
  type CSSProperties,
  type FocusEvent,
  type FormEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate } from "react-router";
import logoArUrl from "@/assets/auth/logo-white-ar.png";
import logoEnUrl from "@/assets/auth/logo-white-en.png";
import { PageTitle } from "@/shared/components/page-title";
import { AuthCheckbox, AuthField, AuthSelect } from "@/features/sign-in/components/auth-controls";
import { CodeBoxes } from "@/shared/components/code-boxes";
import {
  type AuthFieldError,
  confirmError,
  emailError,
  fill,
  nameError,
  nameFromEmail,
  newPasswordError,
  passwordError,
  passwordStrength,
  POLICY_VERSION,
} from "@/shared/utils/auth-rules";
import { countryOptions } from "@/shared/utils/countries";
import { ChildConsentLabel } from "@/features/sign-in/components/child-consent-label";
import { GoogleButton } from "@/features/sign-in/components/google-button";
import {
  type GoogleSignupDetails,
  GoogleSignupForm,
} from "@/features/sign-in/components/google-signup-form";
import { type GreetingKind, playGreeting, stopGreeting } from "@/features/sign-in/utils/greeting";
import {
  type GuideLine,
  type GuidePose,
  GuideScene,
} from "@/features/sign-in/components/guide-scene";
import {
  ArrowBackIcon,
  CheckIcon,
  KeyIcon,
  MailIcon,
  ClockIcon,
  MailCheckIcon,
  RotateIcon,
  CloseIcon,
  AlertIcon,
  GlobeIcon,
  PartyIcon,
  UserPlusIcon,
  VolumeIcon,
  VolumeOffIcon,
} from "@/shared/components/sign-in-icons";
import { NightSky } from "@/shared/components/night-sky";
import {
  forgetAccount,
  mutedChoice,
  rememberChoice,
  saveAccount,
  savedAccounts,
  setMutedChoice,
  setRememberChoice,
  type SavedAccount,
} from "@/shared/utils/saved-accounts";
import { burstAround } from "@/features/sign-in/utils/star-burst";
import { planFromSearch, planToSearch } from "@/shared/utils/plans";
import { LOCALES, LOCALE_NAMES } from "@/shared/i18n/config";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { localizedPath } from "@/shared/i18n/paths";
import { rememberLocale } from "@/shared/i18n/preferred-locale";
import {
  ADMIN_CODE_LENGTH,
  type AdminCodeProblem,
  changeEmail,
  checkAdminCode,
  EMAIL_CODE_LENGTH,
  resendAdminCode,
  resendEmailCode,
  verifyEmailCode,
  logIn,
  register,
  requestPasswordReset,
  RESET_CODE_LENGTH,
  resetPassword,
  type SignedInAccount,
  type TwoStep,
  closedAccount,
  unverifiedAccount,
} from "@/shared/session/account";
import {
  type GoogleLogin,
  type GoogleProblem,
  type GoogleProfile,
  logInWithGoogle,
  registerWithGoogle,
} from "@/shared/session/google-account";
import { homeOf } from "@/shared/session/area-access";
import { homePage } from "@/shared/session/entry";
import { getSession, signIn, useSession } from "@/shared/session/session-store";

// G06 and G03: log in and sign up for parents (FR-AUTH-001), from the designer's file. One page
// for both, so switching slides the two halves of the card instead of loading a new page. Sign up
// has two steps and then the four-digit code emailed to the parent (G04, Figma "tibyan v2"). The
// forgotten password (/forgot-password) follows the design's screens with the API's six-digit
// code in place of its link (docs/contracts/forgot-password.md). A new staff member's first password
// (/set-password, from the invitation email) has the same screens with its own words, and so does a
// parent whose account an admin recovered (/recover-account).

type AuthText = Dictionary["auth"];
type Group = "login" | "signup" | "forgot" | "setup";
type View =
  | "accounts"
  | "password"
  | "form"
  | "signup"
  | "signup-account"
  | "signup-code"
  | "google-signup"
  | "login-code"
  | "success"
  | "forgot-email"
  | "forgot-code"
  | "forgot-new"
  | "forgot-done";
/** The screens in the design's order: moving down it is forward, moving up it is back. */
const VIEW_ORDER: readonly View[] = [
  "accounts",
  "password",
  "form",
  "login-code",
  "signup",
  "signup-account",
  "signup-code",
  "google-signup",
  "success",
  "forgot-email",
  "forgot-code",
  "forgot-new",
  "forgot-done",
];

/** The email in the link of an invitation or a recovery, "#email=...". The part after "#" never reaches a server. */
const invitedEmail = (hash: string) =>
  new URLSearchParams(hash.slice(1)).get("email")?.trim() ?? "";

/** The first screen of each path. */
function startView(group: Group, hasSavedAccounts: boolean, invited = ""): View {
  // The email with the link already has the code
  if (group === "setup") return emailError(invited) ? "forgot-email" : "forgot-code";
  if (group === "signup") return "signup";
  if (group === "forgot") return "forgot-email";
  return hasSavedAccounts ? "accounts" : "form";
}
type ButtonState = "idle" | "loading" | "success";
type Success = { kind: GreetingKind; name: string };

/** How long she waves after a successful log in or sign up, before the welcome screen. */
const WAVE_MS = 2000;
/** When the account opens if there is no greeting to hear: time to read the welcome screen. */
const SILENT_MS = 3500;

const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Shakes a form after a failed submit, unless the visitor prefers less motion. */
function shake(element: HTMLElement | null) {
  if (!element || prefersReducedMotion()) return;
  element.animate(
    [
      { transform: "translateX(0)" },
      { transform: "translateX(-6px)" },
      { transform: "translateX(6px)" },
      { transform: "translateX(-4px)" },
      { transform: "translateX(4px)" },
      { transform: "translateX(0)" },
    ],
    { duration: 420, easing: "cubic-bezier(.36,.07,.19,.97)" },
  );
}

/** Puts the keyboard on a form's first field with an error. */
function focusFirstInvalid(form: HTMLFormElement | null) {
  form?.querySelector<HTMLInputElement>("[aria-invalid='true']")?.focus();
}

/**
 * When a field's message shows: after the visitor leaves the field or tries to send the form,
 * as in the design. The confirmation is checked as it is typed. `filled` fields start as typed.
 */
function useFieldDisplay<Field extends string>(filled: readonly Field[] = []) {
  const [touched, setTouched] = useState<Set<Field>>(() => new Set(filled));
  const [blurred, setBlurred] = useState<Set<Field>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  return {
    submitted,
    setSubmitted,
    touch: (field: Field) => setTouched((current) => new Set(current).add(field)),
    blur: (field: Field) => {
      if (touched.has(field)) setBlurred((current) => new Set(current).add(field));
    },
    isTouched: (field: Field) => touched.has(field),
    shows: (field: Field, live = false) =>
      submitted || blurred.has(field) || (live && touched.has(field)),
  };
}

type SubmitButtonProps = {
  state: ButtonState;
  idle: string;
  loading: string;
  done: string;
  /** While working, only the spinner shows (the newer sign-up design); the words stay for screen readers. */
  quietLoading?: boolean;
  disabled?: boolean;
};

/** "Done!" in the button's place: a state to look at, not a button to press (Osama, 23/12). */
function DoneState({ children }: { children: string }) {
  return (
    <p className={`auth-submit ${buttonClasses("primary", "md", true)}`} data-state="success">
      <CheckIcon />
      {children}
    </p>
  );
}

/** The primary action with the design's three states: ready, working, and done. */
function SubmitButton({ state, idle, loading, done, quietLoading, disabled }: SubmitButtonProps) {
  if (state === "success") return <DoneState>{done}</DoneState>;
  return (
    <Button
      type="submit"
      fullWidth
      loading={state === "loading"}
      disabled={disabled}
      className="auth-submit"
    >
      {state === "loading" ? (
        quietLoading ? (
          <span className="sr-only">{loading}</span>
        ) : (
          loading
        )
      ) : (
        idle
      )}
    </Button>
  );
}

/** The account's first letter in a circle. Decorative: the name is written next to it. */
function Avatar({ account }: { account: SavedAccount }) {
  const initial = (account.name.trim()[0] ?? account.email[0] ?? "").toUpperCase();
  return (
    <span className="auth-avatar" aria-hidden="true">
      {initial}
    </span>
  );
}

type PasswordHandlers = {
  onPasswordFocus: () => void;
  onPasswordBlur: (event: FocusEvent<HTMLInputElement>) => void;
};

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
function LoginForm({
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

/** What the parent typed in the two sign-up steps, kept while moving between them. */
type SignupDraft = {
  name: string;
  country: string;
  email: string;
  password: string;
  confirm: string;
  policy: boolean;
  childConsent: boolean;
};

const EMPTY_DRAFT: SignupDraft = {
  name: "",
  country: "",
  email: "",
  password: "",
  confirm: "",
  policy: false,
  childConsent: false,
};

type DraftProps = {
  t: AuthText;
  draft: SignupDraft;
  onDraft: (change: Partial<SignupDraft>) => void;
};

/** Sign up, step 1 (Figma "tibyan v2"): the parent's name and an optional country. */
function SignupDetailsForm({
  t,
  draft,
  onDraft,
  onContinue,
}: DraftProps & { onContinue: () => void }) {
  const { locale } = useI18n();
  const countries = useMemo(() => countryOptions(locale), [locale]);
  const formRef = useRef<HTMLFormElement>(null);
  const display = useFieldDisplay<"name">();
  const [fixAlert, setFixAlert] = useState("");
  const error = nameError(draft.name);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    display.setSubmitted(true);
    setFixAlert("");
    if (error) {
      shake(formRef.current);
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      requestAnimationFrame(() => setFixAlert(t.fixErrors));
      return;
    }
    onContinue();
  }

  return (
    <form ref={formRef} className="auth-form" noValidate onSubmit={handleSubmit}>
      <AuthField
        id="signup-name"
        label={t.name}
        type="text"
        value={draft.name}
        onChange={(name) => {
          onDraft({ name });
          display.touch("name");
        }}
        onBlur={() => display.blur("name")}
        placeholder={t.namePlaceholder}
        autoComplete="name"
        error={display.shows("name") && error ? t.errors[error] : undefined}
      />
      <AuthSelect
        id="signup-country"
        label={t.country}
        labelNote={t.optional}
        value={draft.country}
        onChange={(country) => onDraft({ country })}
        placeholder={t.countryPlaceholder}
        options={countries}
        autoComplete="country"
      />
      <p className="sr-only" role="alert">
        {fixAlert}
      </p>
      <Button type="submit" fullWidth className="auth-submit">
        {t.continue}
      </Button>
    </form>
  );
}

/**
 * The new password's strength under its field. It rates a password that meets the rules; while a
 * capital or a symbol is missing, the field's own message says what to add instead.
 */
function StrengthMeter({
  id,
  t,
  password,
  error,
}: {
  id: string;
  t: AuthText;
  password: string;
  error?: AuthFieldError;
}) {
  const missingKind = error === "passwordNoCapital" || error === "passwordNoSpecial";
  const strength = missingKind ? 0 : passwordStrength(password);
  return (
    <div id={id} className="auth-strength" data-level={strength}>
      {strength > 0 && (
        <>
          <span className="auth-bars" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span>
            {fill(t.strength, { level: t.strengthLevels[String(strength) as "1" | "2" | "3"] })}
            {strength < 3 && ` · ${t.strengthTip}`}
          </span>
        </>
      )}
    </div>
  );
}

/** An account waiting for its emailed code: new from step 2, or logging in before it was verified. */
type PendingAccount = { token: string; email: string; name: string; signedIn: SignedInAccount };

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
function SignupAccountForm({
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

/** How long before a new code may be asked for, as in the design (30 s). */
const RESEND_MS = 30_000;

type EmailCodeProps = {
  t: AuthText;
  /** The address the code went to, and the new account's token to check it with. */
  email: string;
  token: string;
  /** The code could not be emailed: a new one can be asked for at once. */
  resendNow?: boolean;
  onVerified: (button: HTMLElement | null) => void;
  onChangeEmail: () => void;
  onAnnounce: (text: string) => void;
};

/**
 * G04 (Figma "tibyan v2", "signup-verify"): the four-digit code emailed at sign-up. The boxes are
 * always left to right; typing moves on, Backspace moves back, a pasted or autofilled code fills
 * them all, and Arabic-Indic digits count. A new code can be asked for after 30 seconds, or at once
 * when the API refuses the code (5 wrong tries, or older than 10 minutes).
 */
function EmailCodeForm({
  t,
  email,
  token,
  resendNow,
  onVerified,
  onChangeEmail,
  onAnnounce,
}: EmailCodeProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const [digits, setDigits] = useState<string[]>(() => Array<string>(EMAIL_CODE_LENGTH).fill(""));
  const [state, setState] = useState<ButtonState>("idle");
  // The code's problem, under the boxes in place of the hint.
  const [codeError, setCodeError] = useState<"wrong" | "locked" | "expired">();
  const wrong = codeError !== undefined;
  // A refused code cannot be tried again; a new one is needed.
  const refused = codeError === "locked" || codeError === "expired";
  const [problem, setProblem] = useState<string>();
  const [deadline, setDeadline] = useState(() => Date.now() + (resendNow ? 0 : RESEND_MS));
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

  // Typing again drops a "wrong code" message; a refused code stays refused until a new one comes.
  function edited() {
    setCodeError((current) => (current === "wrong" ? undefined : current));
    setProblem(undefined);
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
    if (result === "failed") return setProblem(t.serverError);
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
    const result = await resendEmailCode(token);
    setResending(false);
    if (result === "verified") return onVerified(null);
    if (result === "failed") return setProblem(t.serverError);
    setDigits(Array<string>(EMAIL_CODE_LENGTH).fill(""));
    setCodeError(undefined);
    setDeadline(Date.now() + RESEND_MS);
    setNow(Date.now());
    onAnnounce(t.codeResent);
    boxes.current[0]?.focus();
  }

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
          <p
            id="code-msg"
            className="auth-msg auth-code-msg"
            data-tone={wrong ? "error" : undefined}
            aria-live="polite"
          >
            {wrong && <AlertIcon />}
            <span>
              {codeError === "locked"
                ? t.codeLocked
                : codeError === "expired"
                  ? t.codeExpired
                  : wrong
                    ? t.codeIncorrect
                    : t.codeHint}
            </span>
          </p>
        </div>
        {problem && (
          <p className="auth-msg auth-form-problem" data-tone="error" role="alert">
            <AlertIcon />
            <span>{problem}</span>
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

/**
 * Forgot password, 1 (Figma "Login and sign up", "forgot-email · Reset your password"): the email
 * the code goes to. The API answers the same whether or not it has an account, so the next screen
 * always comes. The design sends a link; the API sends a six-digit code (Osama, 14/12: the API's
 * way), so the words say "code".
 */
function ForgotEmailForm({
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

/**
 * Forgot password, 2 ("forgot-sent · Check your email", with the API's code in place of the
 * link): the six digits from the email. They are only checked with the new password, so
 * "Continue" moves on once all six are typed, and a refused code comes back here.
 */
function ResetCodeForm({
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

/** The second step of an admin's sign-in: the code from the email (docs/contracts/admin-two-step.md). */
function AdminCodeForm({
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

type ResetField = "password" | "confirm";
type ResetDraft = Record<ResetField, string>;
const EMPTY_RESET: ResetDraft = { password: "", confirm: "" };

/**
 * Forgot password, 3 ("reset-new · Create a new password"): the new password twice, with the
 * sign-up's rules and strength meter. Saving sends the code with it (POST /auth/reset-password).
 */
function ResetPasswordForm({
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

type AccountListProps = {
  t: AuthText;
  accounts: SavedAccount[];
  onPick: (account: SavedAccount) => void;
  onForget: (account: SavedAccount, next?: SavedAccount) => void;
  onUseAnother: () => void;
};

/** The accounts saved on this device: pick one, or forget it. */
function AccountList({ t, accounts, onPick, onForget, onUseAnother }: AccountListProps) {
  return (
    <>
      <ul className="auth-accounts">
        {accounts.map((account, index) => (
          <li key={account.email} className="auth-tile">
            <button
              type="button"
              className="auth-tile-main"
              data-email={account.email}
              aria-label={fill(t.accountTile, account)}
              onClick={() => onPick(account)}
            >
              <Avatar account={account} />
              {/* The tile shows the name only, as in the design; its label also reads the email. */}
              <span className="auth-account-text">
                <span className="auth-account-name">{account.name}</span>
              </span>
            </button>
            <button
              type="button"
              className="auth-tile-forget"
              aria-label={fill(t.forgetAccount, account)}
              onClick={() => onForget(account, accounts[index + 1] ?? accounts[index - 1])}
            >
              <CloseIcon />
            </button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" fullWidth onClick={onUseAnother}>
        <UserPlusIcon />
        {t.useAnother}
      </Button>
    </>
  );
}

/** One of the form panel's screens, with its title, entering with a short slide. */
function ViewFrame({
  title,
  sub,
  titleFocus,
  badge,
  back,
  children,
}: {
  title: string;
  sub?: string;
  titleFocus?: boolean;
  badge?: ReactNode;
  /** The arrow above the title (sign up, step 2): its accessible name, and where it goes. */
  back?: { label: string; onClick: () => void; disabled?: boolean };
  children?: ReactNode;
}) {
  return (
    <section className="auth-view" aria-labelledby="auth-view-title">
      {back && (
        <button
          type="button"
          className="auth-back"
          aria-label={back.label}
          disabled={back.disabled}
          onClick={back.onClick}
        >
          <ArrowBackIcon className="auth-icon auth-flip" />
        </button>
      )}
      {badge}
      <h2 id="auth-view-title" className="auth-view-title" tabIndex={titleFocus ? -1 : undefined}>
        {title}
      </h2>
      {sub && <p className="auth-view-sub">{sub}</p>}
      {children}
    </section>
  );
}

/** What she says, kept by its words' name, so a language switch turns the bubble's words too. */
type Saying = { id: number; words: "salam" | "peek" | "hooray"; wave?: boolean };

/** The sign-in page: G06 at /sign-in, G03 at /sign-up, and the forgotten password. */
export function Component() {
  const { locale, dict } = useI18n();
  const { pathname, search, hash, state: routeState } = useLocation();
  const isSetup = pathname.endsWith("/set-password");
  const isEmailed = isSetup || pathname.endsWith("/recover-account");
  // The first password has the forgotten password's screens, with its own words
  const t = useMemo(
    () =>
      isSetup ? { ...dict.auth, forgot: { ...dict.auth.forgot, ...dict.auth.setup } } : dict.auth,
    [dict.auth, isSetup],
  );
  const navigate = useNavigate();
  // The plan chosen on the landing page. It stays in the address, whichever way the parent gets in
  // (sign up, log in, Google or a new password), and its checkout opens then.
  const plan = planFromSearch(new URLSearchParams(search));
  const planSearch = plan ? `?${planToSearch(plan)}` : "";
  // Where the logo goes: the landing page, or once signed in (the welcome screen) the account's own
  // home, as in the site header and the not-found page.
  const home = homePage(useSession());
  const group: Group = pathname.endsWith("/sign-up")
    ? "signup"
    : pathname.endsWith("/forgot-password")
      ? "forgot"
      : isEmailed
        ? "setup"
        : "login";
  const invited = isEmailed ? invitedEmail(hash) : "";

  const [accounts, setAccounts] = useState<SavedAccount[]>(savedAccounts);
  const [view, setView] = useState<View>(() =>
    startView(group, savedAccounts().length > 0, invited),
  );
  // The forgotten password: the email the code went to, the code typed, and whether the API
  // refused it. The email typed at log in comes along ("Forgot password?").
  const typedEmail = invited || (routeState as { email?: unknown } | null)?.email;
  const [resetEmail, setResetEmail] = useState(typeof typedEmail === "string" ? typedEmail : "");
  const [resetDigits, setResetDigits] = useState<string[]>(() =>
    Array<string>(RESET_CODE_LENGTH).fill(""),
  );
  const [resetRefused, setResetRefused] = useState(false);
  // Whether this page asked for the code, or it came with an invitation
  const [resetAsked, setResetAsked] = useState(false);
  const [resetNew, setResetNew] = useState<ResetDraft>(EMPTY_RESET);
  // Sign up, step 2, while the account is being created: its back arrow fades.
  const [signupBusy, setSignupBusy] = useState(false);
  // As in the design, a new screen comes in from the reading side going forward and from the other
  // side going back (to the saved accounts, or from sign up to log in).
  const [shown, setShown] = useState({ view, way: 1 });
  if (shown.view !== view) {
    const forward = VIEW_ORDER.indexOf(view) >= VIEW_ORDER.indexOf(shown.view);
    setShown({ view, way: forward ? 1 : -1 });
  }
  const [selected, setSelected] = useState<SavedAccount>();
  const [draft, setDraft] = useState<SignupDraft>(EMPTY_DRAFT);
  const changeDraft = (change: Partial<SignupDraft>) =>
    setDraft((current) => ({ ...current, ...change }));
  // An admin whose password was right, waiting for the emailed code.
  const [twoStep, setTwoStep] = useState<{ step: TwoStep; email: string }>();
  // The new account waiting for its emailed code.
  const [pending, setPending] = useState<PendingAccount>();
  // The pending account's code could not be emailed: the code screen offers a new one at once.
  const [codeUnsent, setCodeUnsent] = useState(false);
  const [success, setSuccess] = useState<Success>();
  // A Google account without one here yet: its token, kept until the parent accepts the policies.
  const [googleNew, setGoogleNew] = useState<{ credential: string; profile: GoogleProfile }>();
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleProblem, setGoogleProblem] = useState<GoogleProblem>();
  const [remember, setRemember] = useState(rememberChoice);
  const [muted, setMuted] = useState(mutedChoice);
  const [pose, setPose] = useState<GuidePose>("standing");
  const [saying, setSaying] = useState<Saying>();
  const line = useMemo<GuideLine | undefined>(
    () => saying && { id: saying.id, text: t[saying.words], wave: saying.wave },
    [saying, t],
  );
  const [announcement, setAnnouncement] = useState("");

  // After the language switch, screen readers hear that the language changed (as in the design).
  const shownLocale = useRef(locale);
  useEffect(() => {
    if (shownLocale.current === locale) return;
    shownLocale.current = locale;
    setAnnouncement(t.langChanged);
  }, [locale, t.langChanged]);

  // A language switch turns the card at once, as in the design: without this, sign-up's halves
  // (moved across by a transform that follows the direction) slid over the whole card. Runs before
  // the page takes the new direction, and lets the slide back in two frames later.
  const cardRef = useRef<HTMLElement>(null);
  const cardLocale = useRef(locale);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || cardLocale.current === locale) return;
    cardLocale.current = locale;
    stopGreeting();
    card.dataset.instant = "";
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => delete card.dataset.instant);
    });
    return () => {
      cancelAnimationFrame(frame);
      delete card.dataset.instant;
    };
  }, [locale]);

  const fxRef = useRef<HTMLDivElement>(null);
  const formPanelRef = useRef<HTMLDivElement>(null);
  const welcomeRef = useRef<HTMLDivElement>(null);
  const lineTimer = useRef<number>(undefined);
  const welcomeTimer = useRef<number>(undefined);
  const openTimer = useRef<number>(undefined);
  // False once the page is left: the account must not open over another page.
  const here = useRef(false);
  const poseRef = useRef(pose);
  poseRef.current = pose;
  const firstView = useRef(true);
  const previousGroup = useRef(group);

  function say(words: Saying["words"], ms?: number) {
    window.clearTimeout(lineTimer.current);
    setSaying({ id: Date.now(), words });
    if (ms) lineTimer.current = window.setTimeout(() => setSaying(undefined), ms);
  }

  // She greets the visitor shortly after the page opens.
  useEffect(() => {
    here.current = true;
    const timer = window.setTimeout(() => say("salam", 2600), prefersReducedMotion() ? 200 : 700);
    return () => {
      here.current = false;
      window.clearTimeout(timer);
      window.clearTimeout(lineTimer.current);
      window.clearTimeout(welcomeTimer.current);
      window.clearTimeout(openTimer.current);
      stopGreeting();
    };
    // Once, on arrival.
  }, []);

  // Switching between log in, sign up and the forgotten password: the card's halves slide, and she
  // does a little hop.
  useEffect(() => {
    if (previousGroup.current === group) return;
    previousGroup.current = group;
    if (view === "success") return;
    setView(startView(group, accounts.length > 0, invited));
    setSelected(undefined);
    // The other side starts afresh; logging in asks for the code again if it is still needed.
    setPending(undefined);
    setTwoStep(undefined);
    setGoogleNew(undefined);
    setGoogleProblem(undefined);
    if (group === "forgot" || group === "setup") {
      setResetAsked(false);
      setResetEmail(typeof typedEmail === "string" ? typedEmail : "");
      setResetDigits(Array<string>(RESET_CODE_LENGTH).fill(""));
      setResetRefused(false);
      setResetNew(EMPTY_RESET);
    }
    const timer = window.setTimeout(
      () =>
        burstAround(
          fxRef.current,
          welcomeRef.current?.querySelector(".auth-guide") ?? null,
          6,
          0.35,
        ),
      280,
    );
    return () => window.clearTimeout(timer);
  }, [group, view, accounts.length, typedEmail, invited]);

  // A new screen: move the keyboard to it and tell screen readers, except on arrival.
  useLayoutEffect(() => {
    // A form sent with Enter from a password field leaves before the field loses focus, so she
    // stops covering her eyes here too.
    setPose((current) => (current === "covering" ? "standing" : current));
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    const panel = formPanelRef.current;
    const target =
      panel?.querySelector<HTMLElement>(".auth-view-title[tabindex='-1']") ??
      panel?.querySelector<HTMLElement>("input:not([readonly]):not([type='checkbox'])") ??
      panel?.querySelector<HTMLElement>(".auth-tile-main");
    target?.focus({ preventScroll: true });
    const message: Partial<Record<View, string>> = {
      accounts: t.announceAccounts,
      form: t.announceLogin,
      password: fill(t.announcePassword, { name: selected?.name ?? "" }),
      signup: t.announceSignup,
      "signup-account": t.announceSignupStep2,
      "signup-code": t.announceCode,
      "google-signup": t.google.announceSignup,
      "login-code": t.adminCode.announce,
      "forgot-email": t.forgot.announceEmail,
      "forgot-code": t.forgot.announceCode,
      "forgot-new": t.forgot.announceNew,
      "forgot-done": t.forgot.announceDone,
    };
    setAnnouncement(message[view] ?? "");
    // Announced when the screen changes, not when the language does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, selected]);

  function coverEyes() {
    if (poseRef.current !== "standing") return;
    setPose("covering");
    say("peek", 1600);
  }

  function uncoverEyes(event: FocusEvent<HTMLInputElement>) {
    const next = event.relatedTarget as Element | null;
    if (next?.closest("[data-password-field]")) return;
    setPose((current) => (current === "covering" ? "standing" : current));
  }

  function toggleMuted() {
    const next = !muted;
    setMuted(next);
    setMutedChoice(next);
    if (next) stopGreeting();
  }

  function changeRemember(next: boolean) {
    setRemember(next);
    setRememberChoice(next);
  }

  /** Signs the account in on this device and remembers it, or forgets it, as the parent chose. */
  function keepSignedIn(signedIn: SignedInAccount, email: string, remembered: boolean): string {
    // The name the parent gave at sign-up, as the API returns it; older accounts may have none.
    const given = signedIn.name?.trim() || undefined;
    // "Remember me" keeps the session on this device too; unticked, it ends with the tab.
    signIn(signedIn.token, signedIn.account, given, email, { remember: remembered });
    let name = given ?? nameFromEmail(email);
    if (remembered) name = saveAccount(email, given).name;
    else forgetAccount(email);
    setAccounts(savedAccounts());
    return name;
  }

  /**
   * Stars from the button, her wave and greeting, then the welcome screen. The account opens by itself
   * as soon as the greeting ends (Osama, 23/12).
   */
  function celebrate(kind: GreetingKind, name: string, button: HTMLElement | null) {
    burstAround(fxRef.current, button, 12);
    window.clearTimeout(lineTimer.current);
    setPose(kind === "login" ? "wave-right" : "wave-left");
    setSaying({ id: Date.now(), words: "salam" });
    const started = Date.now();
    void (muted ? Promise.resolve(false) : playGreeting(locale, kind)).then((heard) => {
      if (!here.current) return;
      const wait = heard ? 0 : Math.max(0, started + SILENT_MS - Date.now());
      openTimer.current = window.setTimeout(() => openAccountRef.current(), wait);
    });
    // Then the welcome screen, as in the design: she keeps waving and says "Hooray!".
    welcomeTimer.current = window.setTimeout(() => {
      setSaying({ id: Date.now(), words: "hooray", wave: true });
      setSuccess({ kind, name });
      setView("success");
      setAnnouncement(fill(kind === "login" ? t.successLogin : t.successSignup, { name }));
    }, WAVE_MS);
  }

  function handleLoggedIn(signedIn: SignedInAccount, email: string, button: HTMLElement | null) {
    celebrate("login", keepSignedIn(signedIn, email, remember), button);
  }

  /** An admin's second step. Nobody is signed in until the code is checked. */
  function waitForAdminCode(step: TwoStep, email: string) {
    setTwoStep({ step, email });
    setView("login-code");
  }

  /** Asks for the emailed code. Nobody is signed in until it is checked. */
  function waitForCode(signedIn: SignedInAccount, email: string, sent: boolean) {
    const name = signedIn.name?.trim() || nameFromEmail(email);
    changeDraft({ email });
    setPending({ token: signedIn.token, email, name, signedIn });
    setCodeUnsent(!sent);
    setView("signup-code");
  }

  // The code was right: now the account is signed in, and remembered as the parent chose.
  function handleVerified(button: HTMLElement | null) {
    if (!pending) return;
    const name = keepSignedIn(pending.signedIn, pending.email, isSignup || remember);
    celebrate(isSignup ? "signup" : "login", name, button);
  }

  /** Google's answer, for both of its steps. A new account is always remembered, as at sign-up. */
  function handleGoogle(result: GoogleLogin, credential: string, isNew: boolean) {
    setGoogleBusy(false);
    if (result.kind === "new") {
      setGoogleNew({ credential, profile: result.profile });
      setView("google-signup");
    } else if (result.kind === "problem") {
      setGoogleProblem(result.problem);
    } else {
      const name = keepSignedIn(result.signedIn, result.email, isNew || isSignup || remember);
      celebrate(isNew ? "signup" : "login", name, null);
    }
  }

  async function handleGoogleCredential(credential: string) {
    if (googleBusy) return;
    setGoogleBusy(true);
    setGoogleProblem(undefined);
    handleGoogle(await logInWithGoogle(credential), credential, false);
  }

  async function handleGoogleSignup({ name, country }: GoogleSignupDetails) {
    if (!googleNew || googleBusy) return;
    const { credential } = googleNew;
    setGoogleBusy(true);
    setGoogleProblem(undefined);
    const parent = {
      credential,
      name,
      country,
      policyVersion: POLICY_VERSION,
      childConsent: true as const,
    };
    handleGoogle(await registerWithGoogle(parent), credential, true);
  }

  // "Change email", sent: the account keeps its token, the device forgets the old address.
  function handleEmailChanged(email: string, sent: boolean) {
    if (!pending) return;
    if (email !== pending.email) {
      forgetAccount(pending.email);
      setAccounts(savedAccounts());
      setPending({ ...pending, email });
    }
    setCodeUnsent(!sent);
    setView("signup-code");
  }

  function forget(account: SavedAccount, next?: SavedAccount) {
    forgetAccount(account.email);
    const remaining = savedAccounts();
    setAccounts(remaining);
    setAnnouncement(fill(t.forgotten, account));
    if (remaining.length === 0) {
      setView("form");
      return;
    }
    requestAnimationFrame(() =>
      formPanelRef.current
        ?.querySelector<HTMLElement>(
          `.auth-tile-main[data-email="${CSS.escape(next?.email ?? remaining[0]!.email)}"]`,
        )
        ?.focus(),
    );
  }

  function openAccount() {
    // As in the design: the parent dashboard (P01), which opens "Add a child" when the family has
    // none. The profile picker (G08) stays the way into child mode. A teacher opens their pages.
    // With a plan chosen on the landing page, a parent goes on to its checkout.
    const page = homeOf(getSession());
    const checkout = page === "dashboard" && planSearch ? `/subscription/review${planSearch}` : "";
    void navigate(`/${locale}/${page}${checkout}`);
  }
  // The language may be switched while she speaks, so the timer reads the latest one.
  const openAccountRef = useRef(openAccount);
  openAccountRef.current = openAccount;

  /** The new password is saved: stars from the button, she waves, then "Password changed!". */
  function handlePasswordChanged(button: HTMLElement | null) {
    burstAround(fxRef.current, button, 12);
    window.clearTimeout(lineTimer.current);
    setPose("wave-left");
    setSaying({ id: Date.now(), words: "hooray", wave: true });
    setResetDigits(Array<string>(RESET_CODE_LENGTH).fill(""));
    setResetRefused(false);
    setResetNew(EMPTY_RESET);
    setView("forgot-done");
  }

  const otherLocale = LOCALES.find((candidate) => candidate !== locale) ?? locale;
  const isSignup = group === "signup";
  const isForgot = group === "forgot" || isEmailed;
  const passwordHandlers = { onPasswordFocus: coverEyes, onPasswordBlur: uncoverEyes };

  const googleProblemText =
    googleProblem === "suspended" || googleProblem === "deactivated"
      ? t.closed[googleProblem]
      : googleProblem && t.google.errors[googleProblem];
  // First on the log in and sign up screens, above the email and password (Osama, 16/12).
  const googleButton = (
    <GoogleButton
      busy={googleBusy}
      problem={googleProblemText}
      onCredential={(credential) => void handleGoogleCredential(credential)}
    />
  );

  let panel: ReactNode;
  if (view === "google-signup" && googleNew) {
    panel = (
      <ViewFrame
        title={t.signupTitle}
        sub={t.google.signupFor}
        back={{
          label: t.back,
          onClick: () => {
            setGoogleProblem(undefined);
            setView(startView(group, accounts.length > 0));
          },
          disabled: googleBusy,
        }}
      >
        <p className="auth-view-sub auth-address" dir="ltr">
          {googleNew.profile.email}
        </p>
        <GoogleSignupForm
          profile={googleNew.profile}
          busy={googleBusy}
          problem={googleProblemText}
          onSubmit={(details) => void handleGoogleSignup(details)}
        />
      </ViewFrame>
    );
  } else if (view === "forgot-email") {
    panel = (
      <ForgotEmailForm
        t={t}
        initialEmail={resetEmail}
        onSent={(email) => {
          setResetEmail(email);
          setResetAsked(true);
          setResetDigits(Array<string>(RESET_CODE_LENGTH).fill(""));
          setResetRefused(false);
          setResetNew(EMPTY_RESET);
          setView("forgot-code");
        }}
      />
    );
  } else if (view === "forgot-code") {
    panel = (
      <ResetCodeForm
        t={t}
        email={resetEmail}
        digits={resetDigits}
        onDigits={setResetDigits}
        refused={resetRefused}
        resendNow={!resetAsked}
        onEdit={() => setResetRefused(false)}
        onContinue={() => setView("forgot-new")}
        onChangeEmail={() => setView("forgot-email")}
        onAnnounce={setAnnouncement}
      />
    );
  } else if (view === "forgot-new") {
    panel = (
      <ResetPasswordForm
        t={t}
        email={resetEmail}
        code={resetDigits.join("")}
        onChanged={handlePasswordChanged}
        onRefused={() => {
          setResetRefused(true);
          setView("forgot-code");
        }}
        draft={resetNew}
        onDraft={(change) => setResetNew((current) => ({ ...current, ...change }))}
        {...passwordHandlers}
      />
    );
  } else if (view === "forgot-done") {
    panel = (
      <ViewFrame
        title={t.forgot.doneTitle}
        sub={t.forgot.doneBody}
        titleFocus
        badge={
          <span className="auth-badge" data-tone="success" aria-hidden="true">
            <CheckIcon />
          </span>
        }
      >
        <Button
          fullWidth
          onClick={() => {
            // Log in starts quietly: her "Hooray!" and wave belong to this screen.
            window.clearTimeout(lineTimer.current);
            setSaying(undefined);
            setPose("standing");
            void navigate(`/${locale}/sign-in${planSearch}`);
          }}
        >
          {t.loginButton}
        </Button>
      </ViewFrame>
    );
  } else if (view === "success" && success) {
    panel = (
      <ViewFrame
        title={fill(success.kind === "login" ? t.successLogin : t.successSignup, {
          // Isolated, so an Arabic name in an English sentence (or the reverse) keeps the
          // punctuation around it in place.
          name: `\u2068${success.name}\u2069`,
        })}
        sub={t.successBody}
        titleFocus
        badge={
          <span className="auth-badge" data-tone="success" aria-hidden="true">
            <PartyIcon />
          </span>
        }
      >
        <DoneState>{t.done}</DoneState>
      </ViewFrame>
    );
  } else if (view === "signup") {
    panel = (
      <ViewFrame title={t.signupTitle} sub={t.signupStep1}>
        {googleButton}
        <SignupDetailsForm
          t={t}
          draft={draft}
          onDraft={changeDraft}
          onContinue={() => setView("signup-account")}
        />
      </ViewFrame>
    );
  } else if (view === "signup-account") {
    panel = (
      <ViewFrame
        title={isSignup ? t.signupTitle : t.changeEmail}
        sub={isSignup ? t.signupStep2 : undefined}
        // Back to step 1, or back to the code once the account exists (Ola asked for it).
        back={{
          label: t.back,
          onClick: () => setView(pending ? "signup-code" : "signup"),
          disabled: signupBusy,
        }}
      >
        <SignupAccountForm
          t={t}
          draft={draft}
          onDraft={changeDraft}
          account={pending}
          onRegistered={(signedIn, email) => waitForCode(signedIn, email, true)}
          onEmailChanged={handleEmailChanged}
          onBusy={setSignupBusy}
          {...passwordHandlers}
        />
      </ViewFrame>
    );
  } else if (view === "signup-code" && pending) {
    panel = (
      <EmailCodeForm
        t={t}
        email={pending.email}
        token={pending.token}
        resendNow={codeUnsent}
        onVerified={handleVerified}
        onChangeEmail={() => setView("signup-account")}
        onAnnounce={setAnnouncement}
      />
    );
  } else if (view === "login-code" && twoStep) {
    panel = (
      <AdminCodeForm
        t={t}
        step={twoStep.step}
        onSignedIn={(signedIn, button) => handleLoggedIn(signedIn, twoStep.email, button)}
        onBack={() => {
          setTwoStep(undefined);
          setSelected(undefined);
          setView(startView(group, accounts.length > 0));
        }}
        onAnnounce={setAnnouncement}
      />
    );
  } else if (view === "accounts" && accounts.length > 0) {
    panel = (
      <ViewFrame title={t.loginTitle} sub={t.chooseAccount}>
        {googleButton}
        <AccountList
          t={t}
          accounts={accounts}
          onPick={(account) => {
            setSelected(account);
            setView("password");
          }}
          onForget={forget}
          onUseAnother={() => {
            setSelected(undefined);
            setView("form");
          }}
        />
      </ViewFrame>
    );
  } else {
    const account = view === "password" ? selected : undefined;
    panel = (
      <ViewFrame title={t.loginTitle}>
        {googleButton}
        <LoginForm
          key={account?.email ?? "email"}
          t={t}
          account={account}
          hasSavedAccounts={accounts.length > 0}
          remember={remember}
          onRememberChange={changeRemember}
          planSearch={planSearch}
          onChangeAccount={() => setView("accounts")}
          onSignedIn={handleLoggedIn}
          onUnverified={waitForCode}
          onTwoStep={waitForAdminCode}
          {...passwordHandlers}
        />
      </ViewFrame>
    );
  }

  return (
    <div className="auth-page" data-theme="dark">
      <PageTitle title={isSignup ? t.signupTitle : isForgot ? t.forgot.title : t.loginTitle} />
      <NightSky />
      <header className="auth-top">
        {/* The logo goes home: the landing page (Osama, 13/12), or the account's own pages once the
            visitor is signed in (Osama, 14/12). */}
        <Link to={home ? `/${locale}/${home}` : `/${locale}`} className="auth-logo-link">
          <img
            className="auth-logo"
            src={locale === "ar" ? logoArUrl : logoEnUrl}
            alt={dict.meta.title}
            width={locale === "ar" ? 141 : 163}
            height={32}
          />
        </Link>
        <div className="auth-top-actions">
          <button
            type="button"
            className="auth-pill auth-pill-icon"
            aria-pressed={muted}
            aria-label={muted ? t.unmute : t.mute}
            onClick={toggleMuted}
          >
            {muted ? <VolumeOffIcon /> : <VolumeIcon />}
          </button>
          <Link
            to={localizedPath(pathname, otherLocale) + search + hash}
            hrefLang={otherLocale}
            aria-label={t.langAria}
            className="auth-pill"
            // Same page in the other language: stay where the visitor is.
            preventScrollReset
            onClick={() => rememberLocale(otherLocale)}
          >
            <GlobeIcon />
            <span lang={otherLocale}>{LOCALE_NAMES[otherLocale]}</span>
          </Link>
        </div>
      </header>

      <main className="auth-stage">
        <h1 className="sr-only">{t.heading}</h1>
        {/* Sign up and the forgotten password have the welcome panel on the other side. */}
        <section ref={cardRef} className="auth-card" data-side={isSignup || isForgot ? "b" : "a"}>
          <div ref={welcomeRef} className="auth-panel auth-panel-welcome">
            <div className="auth-welcome">
              <div className="auth-welcome-text">
                <p className="auth-welcome-title">
                  {isSignup
                    ? t.welcomeSignupTitle
                    : isForgot
                      ? t.forgot.welcomeTitle
                      : t.welcomeLoginTitle}
                </p>
                <p className="auth-welcome-body">
                  {isSignup
                    ? t.welcomeSignupBody
                    : isForgot
                      ? t.forgot.welcomeBody
                      : t.welcomeLoginBody}
                </p>
              </div>
              <GuideScene pose={pose} line={line} />
            </div>
          </div>
          <div ref={formPanelRef} className="auth-panel auth-panel-form">
            <div
              key={view}
              className="auth-content"
              style={{ "--auth-way": shown.way } as CSSProperties}
            >
              {panel}
              {/* The design has no "Don't have an account?" line on the code and forgotten-password
                  screens. */}
              {view !== "success" &&
                view !== "signup-code" &&
                view !== "login-code" &&
                view !== "google-signup" &&
                !isForgot && (
                  <p className="auth-foot">
                    <span>{isSignup ? t.haveAccount : t.noAccount}</span>
                    <Link
                      className="auth-link"
                      to={`/${locale}/${isSignup ? "sign-in" : "sign-up"}${planSearch}`}
                    >
                      {isSignup ? t.loginLink : t.signupLink}
                    </Link>
                  </p>
                )}
              {isSetup && view !== "forgot-done" && (
                <p className="auth-foot">
                  <span>{dict.auth.setup.already}</span>
                  <Link className="auth-link" to={`/${locale}/sign-in`}>
                    {t.loginLink}
                  </Link>
                </p>
              )}
            </div>
          </div>
        </section>
      </main>

      <div ref={fxRef} className="auth-fx" aria-hidden="true" />
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </div>
  );
}
