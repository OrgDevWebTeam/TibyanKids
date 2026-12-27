import { AlertBanner, Button, Skeleton, TextField } from "@tibyan/ui";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { type FamilyAccount, changePassword, passwordProblem } from "@/shared/utils/family-account";
import { confirmError, fill, newPasswordError } from "@/shared/utils/auth-rules";
import { KeyIcon } from "@/shared/components/dashboard-icons";
import { formatSince } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession, updateSession } from "@/shared/session/session-store";
import { DashboardDialog } from "./dashboard-dialog";
import { CARD, PHONE_PADDING, RAISED, TITLE, LINK } from "./settings-look";

/**
 * Safety and security: when the password last changed, and Change. A parent who signed up with
 * Google has no password to type as the current one, so theirs is set with an emailed code
 * ("Forgot password"); the design has no look for that.
 */
/** What the Security card needs of an account: the parent's or the content admin's. */
export type PasswordAccount = Pick<
  FamilyAccount,
  "email" | "joinedAt" | "passwordChangedAt" | "passwordUnset"
>;

export function SecurityCard<A extends PasswordAccount>({
  account,
  keep,
  Icon = KeyIcon,
  title,
  quiet = false,
}: {
  account?: A;
  keep: (account: A) => void;
  /** The card's title where a design words it differently (the content admin's "Security"). */
  title?: string;
  /** The content admin's look: a grey icon, and no shadow. */
  quiet?: boolean;
  /** The parent's design has a key; the content admin's a lock. */
  Icon?: typeof KeyIcon;
}) {
  const { dict, locale } = useI18n();
  const p = dict.parentProfile;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  // Never changed: the password is the one chosen at sign-up.
  const since = account?.passwordUnset
    ? p.passwordUnset
    : account &&
      fill(p.passwordChanged, {
        when: formatSince(
          locale,
          new Date(account.passwordChangedAt ?? account.joinedAt),
          new Date(),
        ),
      });

  function close() {
    setOpen(false);
    requestAnimationFrame(() => changeButton.current?.focus());
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={`flex flex-col gap-3 lg:gap-4 ${CARD} ${PHONE_PADDING} ${quiet ? "" : RAISED}`}
    >
      <h2 id={`${id}-title`} className={TITLE}>
        {title ?? p.security}
      </h2>
      <div className="flex items-center gap-3 py-3">
        <Icon className={`size-5 shrink-0 ${quiet ? "text-ink-muted" : "text-primary"}`} />
        <div className="flex min-w-0 flex-1 flex-col lg:gap-1">
          <p className="leading-6 font-bold text-ink">{p.password}</p>
          {since ? (
            <p className="text-caption font-medium text-ink-muted">{since}</p>
          ) : (
            <Skeleton className="h-5 w-40" />
          )}
        </div>
        {account?.passwordUnset ? (
          <Link
            to={`/${locale}/forgot-password`}
            state={{ email: account.email }}
            className={`inline-flex items-center ${LINK}`}
          >
            {p.setPassword}
          </Link>
        ) : (
          <button
            ref={changeButton}
            type="button"
            aria-label={p.changePassword}
            disabled={!account}
            onClick={() => {
              setChanged(false);
              setOpen(true);
            }}
            className={LINK}
          >
            {p.change}
          </button>
        )}
      </div>
      {changed && <AlertBanner tone="success">{p.passwordDialog.done}</AlertBanner>}
      <DashboardDialog
        open={open}
        labelledBy={`${id}-dialog`}
        width="sm:max-w-[520px]"
        onEscape={busy ? undefined : close}
      >
        <PasswordForm
          id={id}
          busy={busy}
          onBusy={setBusy}
          onClose={close}
          onChanged={(passwordChangedAt) => {
            if (account) keep({ ...account, passwordChangedAt });
            setChanged(true);
            close();
          }}
        />
      </DashboardDialog>
    </section>
  );
}

type PasswordFormProps = {
  id: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onChanged: (passwordChangedAt: string) => void;
};

type PasswordField = "current" | "next" | "confirm";

/**
 * Change password, in its own component so it starts empty every time. The new password follows
 * the sign-up rules. The answer's token replaces the session's: every older one stops working.
 */
function PasswordForm({ id, busy, onBusy, onClose, onChanged }: PasswordFormProps) {
  const { dict } = useI18n();
  const t = dict.parentProfile.passwordDialog;
  const errors = dict.auth.errors;
  const [values, setValues] = useState<Record<PasswordField, string>>({
    current: "",
    next: "",
    confirm: "",
  });
  const [problems, setProblems] = useState<Partial<Record<PasswordField, string>>>({});
  const [failure, setFailure] = useState<string>();
  const focus = (field: PasswordField) => document.getElementById(`${id}-${field}`)?.focus();

  useEffect(() => {
    document.getElementById(`${id}-current`)?.focus();
  }, [id]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const { current, next, confirm } = values;
    const nextError = newPasswordError(next);
    const confirmProblem = confirmError(confirm, next);
    const found: Partial<Record<PasswordField, string>> = {
      ...(current === "" ? { current: errors.passwordRequired } : {}),
      ...(nextError ? { next: errors[nextError] } : next === current ? { next: t.same } : {}),
      ...(confirmProblem ? { confirm: errors[confirmProblem] } : {}),
    };
    setProblems(found);
    setFailure(undefined);
    const first = (["current", "next", "confirm"] as const).find((field) => found[field]);
    if (first) return focus(first);
    const session = getSession();
    if (session.status !== "signed-in") return;
    onBusy(true);
    const result = await changePassword(session.token, current, next);
    onBusy(false);
    if (result.ok) {
      updateSession({ token: result.data.token });
      return onChanged(result.data.passwordChangedAt);
    }
    const problem = passwordProblem(result.error);
    if (problem === "wrong") {
      setProblems({ current: t.wrong });
      return focus("current");
    }
    setFailure(problem === "too-many" ? t.tooMany : t.failed);
  }

  const field = (name: PasswordField, label: string, autoComplete: string, hint?: string) => (
    <TextField
      id={`${id}-${name}`}
      type="password"
      dir="ltr"
      label={label}
      hint={hint}
      autoComplete={autoComplete}
      maxLength={72}
      value={values[name]}
      onChange={(event) => setValues((all) => ({ ...all, [name]: event.target.value }))}
      error={problems[name]}
    />
  );

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-secondary text-primary"
      >
        <KeyIcon className="size-6" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-dialog`} className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
          {t.title}
        </h2>
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{t.lead}</p>
      </div>
      {field("current", t.current, "current-password")}
      {field("next", t.new, "new-password", t.newHint)}
      {field("confirm", t.confirm, "new-password")}
      {failure && <AlertBanner tone="danger">{failure}</AlertBanner>}
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
        <Button variant="secondary" className="sm:flex-1" onClick={onClose} disabled={busy}>
          {dict.parentProfile.cancel}
        </Button>
        <Button type="submit" className="sm:flex-1" loading={busy}>
          {t.submit}
        </Button>
      </div>
    </form>
  );
}
