import "@/features/auth/auth.css";
import { Button } from "@tibyan/ui";
import {
  type CSSProperties,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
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
import { PageTitle } from "@/components/page-title";
import { AuthCheckbox, AuthField, AuthSelect } from "@/features/auth/auth-controls";
import {
  type AuthFieldError,
  codeDigits,
  confirmError,
  emailError,
  fill,
  nameError,
  nameFromEmail,
  newPasswordError,
  passwordError,
  passwordStrength,
  POLICY_VERSION,
} from "@/features/auth/auth-rules";
import { countryOptions } from "@/features/auth/countries";
import { markNewAccount } from "@/features/consent/new-account";
import { type GreetingKind, playGreeting, stopGreeting } from "@/features/auth/greeting";
import { type GuideLine, type GuidePose, GuideScene } from "@/features/auth/guide-scene";
import {
  ArrowBackIcon,
  ArrowNextIcon,
  CheckIcon,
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
} from "@/features/auth/icons";
import { NightSky } from "@/components/night-sky";
import {
  forgetAccount,
  mutedChoice,
  rememberChoice,
  saveAccount,
  savedAccounts,
  setMutedChoice,
  setRememberChoice,
  type SavedAccount,
} from "@/features/auth/saved-accounts";
import { burstAround } from "@/features/auth/star-burst";
import { LOCALES, LOCALE_NAMES } from "@/i18n/config";
import { type Dictionary, useI18n } from "@/i18n/locale-data";
import { localizedPath } from "@/i18n/paths";
import { rememberLocale } from "@/i18n/preferred-locale";
import {
  changeEmail,
  EMAIL_CODE_LENGTH,
  resendEmailCode,
  verifyEmailCode,
  logIn,
  register,
  type SignedInAccount,
  unverifiedAccount,
} from "@/lib/session/account";
import { homeOf } from "@/lib/session/area-access";
import { getSession, signIn } from "@/lib/session/session-store";

// G06 and G03: log in and sign up for parents (FR-AUTH-001), from the designer's file. One page
// for both, so switching slides the two halves of the card instead of loading a new page. Sign up
// has two steps and then the four-digit code emailed to the parent (G04, Figma "tibyan v2"). Not
// built yet: the forgotten password screens.

type AuthText = Dictionary["auth"];
type Group = "login" | "signup";
type View =
  "accounts" | "password" | "form" | "signup" | "signup-account" | "signup-code" | "success";
/** The screens in the design's order: moving down it is forward, moving up it is back. */
const VIEW_ORDER: readonly View[] = [
  "accounts",
  "password",
  "form",
  "signup",
  "signup-account",
  "signup-code",
  "success",
];
type ButtonState = "idle" | "loading" | "success";
type Success = { kind: GreetingKind; name: string };

/** How long she waves after a successful log in or sign up, before the welcome screen. */
const WAVE_MS = 2000;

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
 * as in the design. The confirmation is checked as it is typed.
 */
function useFieldDisplay<Field extends string>() {
  const [touched, setTouched] = useState<Set<Field>>(new Set());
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

/** The primary action with the design's three states: ready, working, and done. */
function SubmitButton({ state, idle, loading, done, quietLoading, disabled }: SubmitButtonProps) {
  return (
    <Button
      type="submit"
      fullWidth
      loading={state === "loading"}
      disabled={disabled}
      data-state={state === "success" ? "success" : undefined}
      className="auth-submit"
    >
      {state === "success" && <CheckIcon />}
      {state === "loading" ? (
        quietLoading ? (
          <span className="sr-only">{loading}</span>
        ) : (
          loading
        )
      ) : state === "success" ? (
        done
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
  onChangeAccount: () => void;
  onSignedIn: (signedIn: SignedInAccount, email: string, button: HTMLElement | null) => void;
  /** The password is right, but the email still waits for its code; `sent` says a new one is on its way. */
  onUnverified: (account: SignedInAccount, email: string, sent: boolean) => void;
};

/** Log in with email and password, or with the password only for a saved account. */
function LoginForm({
  t,
  account,
  hasSavedAccounts,
  remember,
  onRememberChange,
  onChangeAccount,
  onSignedIn,
  onUnverified,
  onPasswordFocus,
  onPasswordBlur,
}: LoginFormProps) {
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
      setProblem(result.error.kind === "unauthorized" ? t.wrongCredentials : t.serverError);
      return;
    }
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
      <AuthCheckbox id="login-remember" checked={remember} onChange={onRememberChange} compact>
        {t.rememberMe}
      </AuthCheckbox>
      <p className="sr-only" role="alert">
        {fixAlert}
      </p>
      {problem && (
        <p className="auth-msg auth-form-problem" data-tone="error" role="alert">
          <AlertIcon />
          <span>{problem}</span>
        </p>
      )}
      <SubmitButton state={state} idle={t.loginButton} loading={t.loggingIn} done={t.done} />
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
};

const EMPTY_DRAFT: SignupDraft = {
  name: "",
  country: "",
  email: "",
  password: "",
  confirm: "",
  policy: false,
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
        <ArrowNextIcon className="auth-icon auth-flip" />
      </Button>
    </form>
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
    onBack: () => void;
  };

type SignupField = "email" | "password" | "confirm" | "policy";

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
  onBack,
  onPasswordFocus,
  onPasswordBlur,
}: SignupFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const { email, password, confirm, policy } = draft;
  const [state, setState] = useState<ButtonState>("idle");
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
  };
  const errorText = (field: SignupField, live = false) =>
    display.shows(field, live) && errors[field] ? t.errors[errors[field]!] : undefined;
  // After a log in there is no sign-up draft to show: only the email.
  const emailOnly = Boolean(account) && !password;
  // The meter rates a password that meets the rules; while a capital or a symbol is missing, the
  // field's own message says what to add instead.
  const missingKind =
    errors.password === "passwordNoCapital" || errors.password === "passwordNoSpecial";
  const strength = missingKind ? 0 : passwordStrength(password);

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
      setProblem(changed === "taken" ? t.emailTaken : t.serverError);
      return;
    }
    setState("loading");
    const result = await register({
      name: draft.name.trim(),
      email: address,
      password,
      policyVersion: POLICY_VERSION,
      country: draft.country || undefined,
    });
    if (!result.ok) {
      setState("idle");
      setProblem(result.error.kind === "conflict" ? t.emailTaken : t.serverError);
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
            <div id="signup-strength" className="auth-strength" data-level={strength}>
              {strength > 0 && (
                <>
                  <span className="auth-bars" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>
                    {fill(t.strength, {
                      level: t.strengthLevels[String(strength) as "1" | "2" | "3"],
                    })}
                    {strength < 3 && ` · ${t.strengthTip}`}
                  </span>
                </>
              )}
            </div>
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
      <SubmitButton
        state={state}
        idle={t.verifyButton}
        loading={t.signingUp}
        done={t.done}
        quietLoading
      />
      {/* Back to step 1, or back to the code once the account exists (Ola asked for it). */}
      <button type="button" className="auth-link auth-center" onClick={onBack}>
        <ArrowBackIcon className="auth-icon auth-flip" />
        {t.back}
      </button>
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

  function fillCode(start: number, text: string) {
    const typed = codeDigits(text).slice(0, EMAIL_CODE_LENGTH - start);
    if (!typed) return;
    setDigits((current) => {
      const next = [...current];
      [...typed].forEach((digit, offset) => {
        next[start + offset] = digit;
      });
      return next;
    });
    setCodeError((current) => (current === "wrong" ? undefined : current));
    setProblem(undefined);
    boxes.current[Math.min(start + typed.length, EMAIL_CODE_LENGTH - 1)]?.focus();
  }

  function clearBox(index: number) {
    setDigits((current) => current.map((digit, at) => (at === index ? "" : digit)));
    setCodeError((current) => (current === "wrong" ? undefined : current));
  }

  function type(index: number, value: string) {
    const typed = codeDigits(value);
    if (!typed) return clearBox(index);
    // A digit typed next to the one already there replaces it.
    const old = digits[index];
    fillCode(
      index,
      typed.length === 2 && old && typed.includes(old) ? typed.replace(old, "") : typed,
    );
  }

  function move(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      event.preventDefault();
      clearBox(index - 1);
      boxes.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      boxes.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < EMAIL_CODE_LENGTH - 1) {
      event.preventDefault();
      boxes.current[index + 1]?.focus();
    }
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
          <div
            className="auth-code-boxes"
            role="group"
            aria-label={t.codeAria}
            aria-describedby="code-msg"
            dir="ltr"
          >
            {digits.map((digit, index) => (
              <input
                // The boxes never change places, so their place is their key.
                key={index}
                ref={(element) => {
                  boxes.current[index] = element;
                }}
                className="auth-code-digit"
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? "one-time-code" : "off"}
                value={digit}
                aria-label={t.codeDigits[index]}
                aria-invalid={wrong || undefined}
                aria-describedby="code-msg"
                onFocus={(event) => event.target.select()}
                onChange={(event) => type(index, event.target.value)}
                onKeyDown={(event) => move(index, event)}
                onPaste={(event) => {
                  event.preventDefault();
                  fillCode(index, event.clipboardData.getData("text"));
                }}
              />
            ))}
          </div>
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
  children,
}: {
  title: string;
  sub?: string;
  titleFocus?: boolean;
  badge?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="auth-view" aria-labelledby="auth-view-title">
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
type Saying = { id: number; words: "salam" | "peek" | "hooray" | "letsGo"; wave?: boolean };

/** The sign-in page: G06 at /sign-in and G03 at /sign-up. */
export function Component() {
  const { locale, dict } = useI18n();
  const t = dict.auth;
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const group: Group = pathname.endsWith("/sign-up") ? "signup" : "login";

  const [accounts, setAccounts] = useState<SavedAccount[]>(savedAccounts);
  const [view, setView] = useState<View>(() =>
    group === "signup" ? "signup" : savedAccounts().length > 0 ? "accounts" : "form",
  );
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
  // The new account waiting for its emailed code.
  const [pending, setPending] = useState<PendingAccount>();
  // The pending account's code could not be emailed: the code screen offers a new one at once.
  const [codeUnsent, setCodeUnsent] = useState(false);
  const [success, setSuccess] = useState<Success>();
  const [opening, setOpening] = useState(false);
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
    const timer = window.setTimeout(() => say("salam", 2600), prefersReducedMotion() ? 200 : 700);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(lineTimer.current);
      stopGreeting();
    };
    // Once, on arrival.
  }, []);

  // Switching between log in and sign up: the card's halves slide, and she does a little hop.
  useEffect(() => {
    if (previousGroup.current === group) return;
    previousGroup.current = group;
    if (view === "success") return;
    setView(group === "signup" ? "signup" : accounts.length > 0 ? "accounts" : "form");
    setSelected(undefined);
    // The other side starts afresh; logging in asks for the code again if it is still needed.
    setPending(undefined);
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
  }, [group, view, accounts.length]);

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

  /** Stars from the button, her wave and greeting, then the welcome screen. */
  function celebrate(kind: GreetingKind, name: string, button: HTMLElement | null) {
    burstAround(fxRef.current, button, 12);
    window.clearTimeout(lineTimer.current);
    setPose(kind === "login" ? "wave-right" : "wave-left");
    setSaying({ id: Date.now(), words: "salam" });
    if (!muted) playGreeting(locale, kind);
    // Then the welcome screen, as in the design: she keeps waving and says "Hooray!".
    window.setTimeout(() => {
      setSaying({ id: Date.now(), words: "hooray", wave: true });
      setSuccess({ kind, name });
      setView("success");
      setAnnouncement(fill(kind === "login" ? t.successLogin : t.successSignup, { name }));
    }, WAVE_MS);
  }

  function handleLoggedIn(signedIn: SignedInAccount, email: string, button: HTMLElement | null) {
    celebrate("login", keepSignedIn(signedIn, email, remember), button);
  }

  /** Asks for the emailed code. Nobody is signed in until it is checked. */
  function waitForCode(signedIn: SignedInAccount, email: string, sent: boolean) {
    const name = signedIn.name?.trim() || nameFromEmail(email);
    changeDraft({ email });
    setPending({ token: signedIn.token, email, name, signedIn });
    setCodeUnsent(!sent);
    setView("signup-code");
  }

  // The code was right: now the account is signed in, and remembered as the parent chose. It is
  // new, so the dashboard asks for the family's consent once.
  function handleVerified(button: HTMLElement | null) {
    if (!pending) return;
    markNewAccount(pending.signedIn.account.userId);
    const name = keepSignedIn(pending.signedIn, pending.email, isSignup || remember);
    celebrate(group, name, button);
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

  function openDashboard() {
    if (opening) return;
    setOpening(true);
    stopGreeting();
    setSaying({ id: Date.now(), words: "letsGo", wave: true });
    // As in the design: the parent dashboard (P01), which opens "Add a child" when the family has
    // none. The profile picker (G08) stays the way into child mode. A teacher opens their pages.
    const home = homeOf(getSession());
    window.setTimeout(() => void navigate(`/${locale}/${home}`), 550);
  }

  const otherLocale = LOCALES.find((candidate) => candidate !== locale) ?? locale;
  const isSignup = group === "signup";
  const passwordHandlers = { onPasswordFocus: coverEyes, onPasswordBlur: uncoverEyes };

  let panel: ReactNode;
  if (view === "success" && success) {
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
          <span className="auth-badge" aria-hidden="true">
            <PartyIcon />
          </span>
        }
      >
        <Button fullWidth loading={opening} onClick={openDashboard}>
          {opening ? t.opening : t.continue}
        </Button>
      </ViewFrame>
    );
  } else if (view === "signup") {
    panel = (
      <ViewFrame title={t.signupTitle} sub={t.signupStep1}>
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
      >
        <SignupAccountForm
          t={t}
          draft={draft}
          onDraft={changeDraft}
          account={pending}
          onRegistered={(signedIn, email) => waitForCode(signedIn, email, true)}
          onEmailChanged={handleEmailChanged}
          onBack={() => setView(pending ? "signup-code" : "signup")}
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
  } else if (view === "accounts" && accounts.length > 0) {
    panel = (
      <ViewFrame title={t.loginTitle} sub={t.chooseAccount}>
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
        <LoginForm
          key={account?.email ?? "email"}
          t={t}
          account={account}
          hasSavedAccounts={accounts.length > 0}
          remember={remember}
          onRememberChange={changeRemember}
          onChangeAccount={() => setView("accounts")}
          onSignedIn={handleLoggedIn}
          onUnverified={waitForCode}
          {...passwordHandlers}
        />
      </ViewFrame>
    );
  }

  return (
    <div className="auth-page" data-theme="dark">
      <PageTitle title={isSignup ? t.signupTitle : t.loginTitle} />
      <NightSky />
      <header className="auth-top">
        {/* The logo goes home (the landing page), as on every page. */}
        <Link to={`/${locale}`} className="auth-logo-link">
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
            to={localizedPath(pathname, otherLocale) + search}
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
        <section ref={cardRef} className="auth-card" data-side={isSignup ? "b" : "a"}>
          <div ref={welcomeRef} className="auth-panel auth-panel-welcome">
            <div className="auth-welcome">
              <div className="auth-welcome-text">
                <p className="auth-welcome-title">
                  {isSignup ? t.welcomeSignupTitle : t.welcomeLoginTitle}
                </p>
                <p className="auth-welcome-body">
                  {isSignup ? t.welcomeSignupBody : t.welcomeLoginBody}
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
              {view !== "success" && view !== "signup-code" && (
                <p className="auth-foot">
                  <span>{isSignup ? t.haveAccount : t.noAccount}</span>
                  <Link className="auth-link" to={`/${locale}/${isSignup ? "sign-in" : "sign-up"}`}>
                    {isSignup ? t.loginLink : t.signupLink}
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
