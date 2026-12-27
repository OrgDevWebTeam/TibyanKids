import "@/shared/styles/auth.css";
import { AlertBanner, Button, TextField } from "@tibyan/ui";
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  type EmailAccount,
  type EmailCalls,
  type EmailProblem,
  FAMILY_EMAIL,
  emailProblem,
} from "@/shared/utils/family-account";
import { emailError, fill } from "@/shared/utils/auth-rules";
import { CodeBoxes } from "@/shared/components/code-boxes";
import { MailIcon } from "@/shared/components/sign-in-icons";
import { renameAccount } from "@/shared/utils/saved-accounts";
import { FOCUS_RING } from "./frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession, updateSession } from "@/shared/session/session-store";
import { DashboardDialog } from "./dashboard-dialog";
import { GoogleConfirm } from "./google-confirm";

// "Change email" on Parent Profile (docs/contracts/parent-settings.md): the new address with the
// parent's password or Google account, then the code sent to that address. Until the code is typed
// the account keeps its old email. The design has no frame for it: it follows Change password.

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;
/** A code with nothing typed. */
const emptyCode = () => Array<string>(CODE_LENGTH).fill("");

const LINK = `min-h-11 rounded-sm px-1 leading-6 font-bold text-link underline underline-offset-4 hover:no-underline disabled:text-ink-disabled disabled:no-underline ${FOCUS_RING}`;

type ChangeEmailProps = {
  open: boolean;
  account: EmailAccount;
  onClose: () => void;
  onChanged: (email: string) => void;
  /** The routes it calls: the parent's unless given (the content admin's Admin profile). */
  calls?: EmailCalls;
  /** The new address already typed (the content admin's edit form), for the first step. */
  initialEmail?: string;
};

/** Changes the account's email, with the password and a code. */
export function ChangeEmail({
  open,
  account,
  onClose,
  onChanged,
  calls = FAMILY_EMAIL,
  initialEmail,
}: ChangeEmailProps) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  return (
    <DashboardDialog
      open={open}
      labelledBy={`${id}-title`}
      width="sm:max-w-[520px]"
      onEscape={busy ? undefined : onClose}
    >
      <Steps
        id={id}
        account={account}
        busy={busy}
        onBusy={setBusy}
        onClose={onClose}
        onChanged={onChanged}
        calls={calls}
        initialEmail={initialEmail}
      />
    </DashboardDialog>
  );
}

type StepsProps = Omit<ChangeEmailProps, "open"> & {
  id: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
};

/** In its own component, so it starts empty every time the dialog opens. */
function Steps({
  id,
  account,
  busy,
  onBusy,
  onClose,
  onChanged,
  calls = FAMILY_EMAIL,
  initialEmail,
}: StepsProps) {
  const [email, setEmail] = useState(initialEmail ?? "");
  const [sent, setSent] = useState(false);

  if (!sent) {
    return (
      <AddressForm
        id={id}
        account={account}
        email={email}
        onEmail={setEmail}
        busy={busy}
        onBusy={onBusy}
        onClose={onClose}
        onSent={() => setSent(true)}
        calls={calls}
      />
    );
  }
  return (
    <CodeForm
      id={id}
      email={email.trim()}
      busy={busy}
      onBusy={onBusy}
      onBack={() => setSent(false)}
      onClose={onClose}
      calls={calls}
      onConfirmed={(next) => {
        updateSession({ email: next });
        renameAccount(account.email, next);
        onChanged(next);
      }}
    />
  );
}

/** The title of one step. */
function StepHeader({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <>
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-secondary text-primary [&_svg]:size-6"
      >
        <MailIcon />
      </span>
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
          {title}
        </h2>
        <div className="leading-6 font-medium text-ink-muted rtl:leading-7">{children}</div>
      </div>
    </>
  );
}

type AddressFormProps = {
  id: string;
  account: EmailAccount;
  calls: EmailCalls;
  email: string;
  onEmail: (email: string) => void;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onSent: () => void;
};

/** 1: the new address, and that it is really the parent who asks. */
function AddressForm({
  id,
  account,
  email,
  onEmail,
  busy,
  onBusy,
  onClose,
  onSent,
  calls,
}: AddressFormProps) {
  const { dict } = useI18n();
  const t = dict.parentProfile.emailDialog;
  const errors = dict.auth.errors;
  const [password, setPassword] = useState("");
  const [credential, setCredential] = useState<string>();
  const [emailText, setEmailText] = useState<string>();
  const [passwordText, setPasswordText] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const usesPassword = !account.passwordUnset && !credential;
  const focus = (field: "email" | "password") => document.getElementById(`${id}-${field}`)?.focus();

  useEffect(() => {
    document.getElementById(`${id}-email`)?.focus();
  }, [id]);

  function showProblem(problem: EmailProblem) {
    const text = t.problems[problem];
    if (problem === "same" || problem === "taken") {
      setEmailText(text);
      return focus("email");
    }
    if (problem === "wrongPassword") {
      setPasswordText(text);
      return focus("password");
    }
    // Each try needs a new token from Google.
    if (problem === "mismatch" || problem === "googleExpired") setCredential(undefined);
    setFailure(text);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next = email.trim();
    const problem = emailError(next);
    const same = next.toLowerCase() === account.email.toLowerCase();
    const noPassword = usesPassword && password === "";
    setEmailText(problem ? errors[problem] : same ? t.problems.same : undefined);
    setPasswordText(noPassword ? errors.passwordRequired : undefined);
    setFailure(undefined);
    if (problem || same) return focus("email");
    if (noPassword) return focus("password");
    const session = getSession();
    if (session.status !== "signed-in") return;
    onBusy(true);
    const result = await calls.start(
      session.token,
      next,
      credential ? { credential } : { password },
    );
    onBusy(false);
    if (result.ok) onSent();
    else showProblem(emailProblem(result.error));
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <StepHeader id={id} title={t.title}>
        {t.lead}
      </StepHeader>
      <TextField
        id={`${id}-email`}
        type="email"
        dir="ltr"
        label={t.newEmail}
        autoComplete="email"
        maxLength={254}
        value={email}
        onChange={(event) => onEmail(event.target.value)}
        error={emailText}
      />
      {credential && <AlertBanner tone="success">{t.google.confirmed}</AlertBanner>}
      {!credential && account.googleLinked && (
        <GoogleConfirm
          lead={account.passwordUnset ? t.google.only : t.google.lead}
          or={account.passwordUnset ? undefined : t.google.or}
          onCredential={(next) => {
            setCredential(next);
            setPassword("");
            setPasswordText(undefined);
            setFailure(undefined);
          }}
        />
      )}
      {usesPassword && (
        <TextField
          id={`${id}-password`}
          type="password"
          dir="ltr"
          label={t.password}
          autoComplete="current-password"
          maxLength={72}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={passwordText}
        />
      )}
      {failure && <AlertBanner tone="danger">{failure}</AlertBanner>}
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
        <Button variant="secondary" className="sm:flex-1" onClick={onClose} disabled={busy}>
          {dict.parentProfile.cancel}
        </Button>
        <Button
          type="submit"
          className="sm:flex-1"
          loading={busy}
          disabled={!usesPassword && !credential}
        >
          {t.send}
        </Button>
      </div>
    </form>
  );
}

type CodeFormProps = {
  id: string;
  email: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onBack: () => void;
  onClose: () => void;
  calls: EmailCalls;
  onConfirmed: (email: string) => void;
};

/** 2: the code from the new mailbox. Only a right one changes the email. */
function CodeForm({ id, email, busy, onBusy, onBack, onClose, calls, onConfirmed }: CodeFormProps) {
  const { dict } = useI18n();
  const t = dict.parentProfile.emailDialog;
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const [digits, setDigits] = useState(emptyCode);
  const [codeText, setCodeText] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [resent, setResent] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const waiting = secondsLeft > 0;

  useEffect(() => boxes.current[0]?.focus(), []);

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setSecondsLeft((left) => left - 1), 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);

  function startAgain() {
    setDigits(emptyCode);
    boxes.current[0]?.focus();
  }

  function showProblem(problem: EmailProblem) {
    const text = t.problems[problem];
    if (problem !== "wrongCode" && problem !== "expired") return setFailure(text);
    setCodeText(text);
    startAgain();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const session = getSession();
    if (busy || session.status !== "signed-in" || !digits.every(Boolean)) return;
    setFailure(undefined);
    onBusy(true);
    const result = await calls.confirm(session.token, digits.join(""));
    onBusy(false);
    if (result.ok) onConfirmed(result.data.email);
    else showProblem(emailProblem(result.error));
  }

  async function resend() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setFailure(undefined);
    setCodeText(undefined);
    setResent(false);
    onBusy(true);
    const result = await calls.resend(session.token);
    onBusy(false);
    if (!result.ok) return setFailure(t.problems[emailProblem(result.error)]);
    setResent(true);
    setSecondsLeft(RESEND_SECONDS);
    startAgain();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <StepHeader id={id} title={t.codeTitle}>
        <p>{t.codeLead}</p>
        <p className="font-bold break-words text-ink">
          <bdi>{email}</bdi>
        </p>
        <p className="mt-2 text-sm">{t.codeNote}</p>
      </StepHeader>
      <div className="flex flex-col gap-2">
        <CodeBoxes
          digits={digits}
          onDigits={setDigits}
          onEdit={() => setCodeText(undefined)}
          boxes={boxes}
          groupLabel={t.codeAria}
          boxLabels={digits.map((_, index) => fill(t.codeDigit, { n: String(index + 1) }))}
          describedBy={`${id}-code`}
          invalid={Boolean(codeText)}
        />
        <p
          id={`${id}-code`}
          aria-live="polite"
          className={`text-sm font-medium ${codeText ? "text-danger" : "text-ink-muted"}`}
        >
          {codeText ?? (resent ? t.resent : t.codeHint)}
        </p>
      </div>
      {failure && <AlertBanner tone="danger">{failure}</AlertBanner>}
      <div className="flex flex-wrap justify-between gap-x-6">
        <button
          type="button"
          className={LINK}
          disabled={waiting || busy}
          onClick={() => void resend()}
        >
          {waiting ? fill(t.resendIn, { s: String(secondsLeft) }) : t.resend}
        </button>
        <button type="button" className={LINK} disabled={busy} onClick={onBack}>
          {t.another}
        </button>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
        <Button variant="secondary" className="sm:flex-1" onClick={onClose} disabled={busy}>
          {dict.parentProfile.cancel}
        </Button>
        <Button
          type="submit"
          className="sm:flex-1"
          loading={busy}
          disabled={!digits.every(Boolean)}
        >
          {t.confirm}
        </Button>
      </div>
    </form>
  );
}
