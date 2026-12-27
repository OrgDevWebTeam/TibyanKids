import "@/shared/styles/auth.css";
import { Button } from "@tibyan/ui";
import {
  type CSSProperties,
  type FocusEvent,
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
import { emailError, fill, nameFromEmail, POLICY_VERSION } from "@/shared/utils/auth-rules";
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
  CheckIcon,
  GlobeIcon,
  PartyIcon,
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
import { useI18n } from "@/shared/i18n/locale-data";
import { localizedPath } from "@/shared/i18n/paths";
import { rememberLocale } from "@/shared/i18n/preferred-locale";
import { RESET_CODE_LENGTH, type SignedInAccount, type TwoStep } from "@/shared/session/account";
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
import {
  type Group,
  type View,
  VIEW_ORDER,
  type Success,
  WAVE_MS,
  SILENT_MS,
  prefersReducedMotion,
  DoneState,
} from "@/features/sign-in/components/form-basics";
import { LoginForm } from "@/features/sign-in/components/login-form";
import {
  type SignupDraft,
  EMPTY_DRAFT,
  SignupDetailsForm,
} from "@/features/sign-in/components/signup-details-form";
import {
  type PendingAccount,
  SignupAccountForm,
} from "@/features/sign-in/components/signup-account-form";
import { EmailCodeForm } from "@/features/sign-in/components/email-code-form";
import { ForgotEmailForm } from "@/features/sign-in/components/forgot-email-form";
import { ResetCodeForm } from "@/features/sign-in/components/reset-code-form";
import { AdminCodeForm } from "@/features/sign-in/components/admin-code-form";
import {
  type ResetDraft,
  EMPTY_RESET,
  ResetPasswordForm,
} from "@/features/sign-in/components/reset-password-form";
import { AccountList } from "@/features/sign-in/components/account-list";
import { ViewFrame } from "@/features/sign-in/components/view-frame";

// G06 and G03: log in and sign up for parents (FR-AUTH-001), from the designer's file. One page
// for both, so switching slides the two halves of the card instead of loading a new page. Sign up
// has two steps and then the four-digit code emailed to the parent (G04, Figma "tibyan v2"). The
// forgotten password (/forgot-password) follows the design's screens with the API's six-digit
// code in place of its link (docs/contracts/forgot-password.md). A new staff member's first password
// (/set-password, from the invitation email) has the same screens with its own words, and so does a
// parent whose account an admin recovered (/recover-account).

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
