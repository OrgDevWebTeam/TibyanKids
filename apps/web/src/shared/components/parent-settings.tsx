import { AlertBanner, Button, SelectField, Skeleton, TextField } from "@tibyan/ui";
import {
  type FormEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  type FamilyAccount,
  NOTIFICATION_KEYS,
  type NotificationKey,
  accountChanges,
  changePassword,
  passwordProblem,
  updateFamilyAccount,
  updateNotifications,
} from "@/shared/utils/family-account";
import {
  type AuthFieldError,
  NAME_MAX_LENGTH,
  confirmError,
  fill,
  nameError,
  newPasswordError,
} from "@/shared/utils/auth-rules";
import { countryOptions } from "@/shared/utils/countries";
import {
  CheckIcon,
  ChevronDownIcon,
  KeyIcon,
  MoonIcon,
  PencilIcon,
  SettingsIcon,
  SunIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { type Locale } from "@/shared/i18n/config";
import { formatSince } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { localizedPath } from "@/shared/i18n/paths";
import { rememberLocale } from "@/shared/i18n/preferred-locale";
import { getSession, updateSession, useSession } from "@/shared/session/session-store";
import { type ThemeChoice, useThemeChoice } from "@/shared/utils/theme";
import { ChangeEmail } from "./change-email";
import { DashboardDialog } from "./dashboard-dialog";

// Parent profile's settings (Figma "Parent Dashboard", section 8 · Parent Profile, with its
// Editing frames; docs/contracts/parent-settings.md): Personal information and its edit form,
// Safety and security (the password) and Notifications. The design has no frame for changing the
// password, so that pop-up follows Delete profile's (noted for Ola).

export const CARD = "rounded-card border border-line bg-surface p-6";
// 16px on a phone, for every card but the details.
export const PHONE_PADDING = "max-lg:p-4";
// Elevation/1: the details, security and notifications cards.
export const RAISED =
  "shadow-[0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent),0_1px_2px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

export const TITLE = "text-lg leading-6 font-bold text-ink rtl:leading-7";

/** Link · Change: always underlined, 44px to touch. */
export const LINK = `min-h-11 rounded-sm px-1 leading-6 font-bold text-link underline underline-offset-4 hover:no-underline disabled:text-ink-disabled ${FOCUS_RING}`;

/** The design's checkbox: 24px, border/strong, the brand fill and a white check when ticked. */
export const CHECKBOX = `peer size-6 cursor-pointer appearance-none rounded-lg border-2 border-control bg-surface checked:border-primary checked:bg-primary hover:border-control-hover aria-disabled:cursor-wait ${FOCUS_RING}`;

// Inputs/Text field: 64px with border/input at rest. The hover, editing, error and disabled looks
// stay the shared field's.
export const FIELD =
  "h-16 [&:not(:hover,:focus,:disabled,[aria-invalid=true])]:border-[#9c8eff] in-data-[theme=dark]:[&:not(:hover,:focus,:disabled,[aria-invalid=true])]:border-[#7c5cff]";

const THEME_ICONS: Record<ThemeChoice, typeof SunIcon> = {
  light: SunIcon,
  dark: MoonIcon,
  system: SettingsIcon,
};

/** The name of a country in the page language, from its two-letter code. */
function countryName(locale: Locale, code: string): string {
  return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
}

type CardProps = {
  /** Missing while the account loads, or when it could not be loaded. */
  account?: FamilyAccount;
  /** Keeps the account the API answered with. */
  keep: (account: FamilyAccount) => void;
};

/** Personal information: the details, and the edit form behind the pencil. */
export function PersonalInfoCard({ account, keep }: CardProps) {
  const { dict, locale } = useI18n();
  const p = dict.parentProfile;
  const session = useSession();
  const [theme] = useThemeChoice();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<"changes" | "email">();
  const [changingEmail, setChangingEmail] = useState(false);
  const emailButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const signedIn = session.status === "signed-in" ? session : undefined;
  const name = account?.name ?? signedIn?.name;
  const email = account?.email ?? signedIn?.email;

  function startEditing() {
    setSaved(undefined);
    setEditing(true);
  }

  function stopEditing(didSave: boolean) {
    setEditing(false);
    setSaved(didSave ? "changes" : undefined);
    // Back on the pencil, which comes back once the details show again.
    requestAnimationFrame(() => editButton.current?.focus());
  }

  function stopChangingEmail() {
    setChangingEmail(false);
    requestAnimationFrame(() => emailButton.current?.focus());
  }

  return (
    <section
      aria-labelledby="parent-info"
      className={`flex flex-col ${CARD} ${editing ? PHONE_PADDING : ""} ${RAISED}`}
    >
      <div className={`flex items-center justify-between gap-2 ${editing ? "pb-4" : "pb-2"}`}>
        <h2 id="parent-info" className={TITLE}>
          {p.info}
        </h2>
        {!(editing && account) && (
          <button
            ref={editButton}
            type="button"
            aria-label={p.edit}
            aria-disabled={account ? undefined : "true"}
            onClick={() => account && startEditing()}
            className={`grid size-14 place-items-center rounded-full text-link hover:bg-secondary aria-disabled:cursor-not-allowed aria-disabled:text-ink-disabled ${FOCUS_RING}`}
          >
            <PencilIcon className="size-6" />
          </button>
        )}
      </div>
      {/* As on Child Profile. */}
      {saved && (
        <div className="pb-4">
          <AlertBanner tone="success">
            {saved === "email" ? p.emailDialog.done : dict.dashboard.profile.saved}
          </AlertBanner>
        </div>
      )}
      {editing && account ? (
        <AccountForm
          account={account}
          keep={keep}
          emailButton={emailButton}
          onChangeEmail={() => {
            setSaved(undefined);
            setChangingEmail(true);
          }}
          onCancel={() => stopEditing(false)}
          onSaved={(answer, changed) => {
            keep(answer);
            stopEditing(changed);
          }}
        />
      ) : (
        <dl className="flex flex-col divide-y divide-line">
          {name && (
            <Detail label={p.fullName}>
              <bdi>{name}</bdi>
            </Detail>
          )}
          {email && (
            <Detail label={p.email}>
              <bdi>{email}</bdi>
            </Detail>
          )}
          {account?.country && (
            <Detail label={p.country}>{countryName(locale, account.country)}</Detail>
          )}
          <Detail label={p.language}>
            <span lang={locale}>{p.languages[locale]}</span>
          </Detail>
          <Detail label={p.theme}>{p.themes[theme]}</Detail>
        </dl>
      )}
      {/* Outside the edit form: a form cannot hold another one. */}
      {account && (
        <ChangeEmail
          open={changingEmail}
          account={account}
          onClose={stopChangingEmail}
          onChanged={(next) => {
            keep({ ...account, email: next });
            setSaved("email");
            stopChangingEmail();
          }}
        />
      )}
    </section>
  );
}

/** A row of Personal information: a Caption label over a Label value, 16px above and below. */
export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-4">
      <dt className="text-caption font-medium text-ink-muted">{label}</dt>
      <dd className="leading-6 font-bold break-words text-ink">{children}</dd>
    </div>
  );
}

type AccountFormProps = {
  account: FamilyAccount;
  keep: (account: FamilyAccount) => void;
  emailButton: RefObject<HTMLButtonElement | null>;
  onChangeEmail: () => void;
  onCancel: () => void;
  /** `changed` is false when Save was pressed with nothing new. */
  onSaved: (account: FamilyAccount, changed: boolean) => void;
};

/**
 * The Editing frame: name, email (changed in its own pop-up, with a code), country (optional), the
 * site language and the theme, 16px apart, then Cancel and Save changes. The language and the theme
 * apply as soon as they are chosen; Save is for the name and the country.
 */
function AccountForm({
  account,
  keep,
  emailButton,
  onChangeEmail,
  onCancel,
  onSaved,
}: AccountFormProps) {
  const { dict, locale } = useI18n();
  const p = dict.parentProfile;
  const id = useId();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [name, setName] = useState(account.name);
  const [country, setCountry] = useState(account.country ?? "");
  // The language just chosen, until the page is in it.
  const [chosen, setChosen] = useState<Locale>();
  const languageSaves = useRef(Promise.resolve());
  const [nameProblem, setNameProblem] = useState<AuthFieldError>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const countries = useMemo(() => countryOptions(locale), [locale]);
  // The page's language first, as in both language frames. The order stays when another is chosen, so
  // the cards do not swap under the pointer.
  const [languages] = useState<Locale[]>(locale === "ar" ? ["ar", "en"] : ["en", "ar"]);

  useEffect(() => setChosen(undefined), [locale]);

  useEffect(() => {
    document.getElementById(`${id}-name`)?.focus();
  }, [id]);

  /** The page changes at once; the account is saved behind it, one choice after the other. */
  function chooseLanguage(next: Locale) {
    setFailed(false);
    setChosen(next);
    rememberLocale(next);
    // keepPage: the form, with what was typed, stays while the other language loads.
    void navigate(localizedPath(pathname, next), { replace: true, state: { keepPage: true } });
    languageSaves.current = languageSaves.current.then(async () => {
      const session = getSession();
      if (session.status !== "signed-in") return;
      const result = await updateFamilyAccount(session.token, { locale: next });
      if (result.ok) keep(result.data);
      else setFailed(true);
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = nameError(name);
    setNameProblem(problem);
    if (problem) return document.getElementById(`${id}-name`)?.focus();
    const session = getSession();
    if (session.status !== "signed-in") return;
    const changes = accountChanges(account, { name, country });
    let saved = account;
    const accountChanged = Object.keys(changes).length > 0;
    if (accountChanged) {
      setSaving(true);
      setFailed(false);
      const result = await updateFamilyAccount(session.token, changes);
      setSaving(false);
      if (!result.ok) return setFailed(true);
      saved = result.data;
      if (changes.name) updateSession({ name: saved.name });
    }
    onSaved(saved, accountChanged);
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <TextField
        id={`${id}-name`}
        label={p.fullName}
        className={FIELD}
        autoComplete="name"
        maxLength={NAME_MAX_LENGTH}
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={nameProblem && dict.auth.errors[nameProblem]}
      />
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <TextField
            id={`${id}-email`}
            label={p.email}
            className={FIELD}
            type="email"
            dir="ltr"
            value={account.email}
            readOnly
            disabled
          />
        </div>
        <button
          ref={emailButton}
          type="button"
          aria-label={p.emailDialog.title}
          onClick={onChangeEmail}
          className={`mb-2.5 ${LINK}`}
        >
          {p.change}
        </button>
      </div>
      <div className="relative">
        <SelectField
          id={`${id}-country`}
          label={p.country}
          note={p.optional}
          className={`appearance-none pe-12! ${FIELD}`}
          autoComplete="country"
          value={country}
          onChange={(event) => setCountry(event.target.value)}
          options={
            account.country
              ? countries
              : [{ value: "", label: dict.auth.countryPlaceholder }, ...countries]
          }
        />
        {/* The design's chevron, in place of the browser's. */}
        <ChevronDownIcon className="pointer-events-none absolute end-4 bottom-5.5 size-5 text-ink-muted" />
      </div>
      <hr className="border-line" />
      <LanguageChoice
        id={id}
        languages={languages}
        chosen={chosen ?? locale}
        onChoose={chooseLanguage}
      />
      <ThemeChoiceField id={id} />
      <hr className="border-line" />
      {failed && <AlertBanner tone="danger">{p.saveFailed}</AlertBanner>}
      <div className="flex flex-wrap items-center justify-end gap-6">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className={`min-h-control rounded-button px-4 leading-6 font-bold text-link hover:underline ${FOCUS_RING}`}
        >
          {p.cancel}
        </button>
        <Button type="submit" loading={saving}>
          {p.save}
        </Button>
      </div>
    </form>
  );
}

/** Website language: a card for each, the page's own first. Applies as soon as it is chosen. */
export function LanguageChoice({
  id,
  languages,
  chosen,
  onChoose,
}: {
  id: string;
  languages: Locale[];
  chosen: Locale;
  onChoose: (locale: Locale) => void;
}) {
  const { dict } = useI18n();
  const p = dict.parentProfile;
  return (
    <fieldset>
      <legend className="mb-3 leading-6 font-bold text-ink">{p.language}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {languages.map((code) => (
          <label
            key={code}
            className="group flex min-h-[78px] cursor-pointer items-center gap-3 rounded-2xl border border-[var(--tibyan-border)] bg-surface p-4 has-[:checked]:border-primary has-[:checked]:bg-secondary has-[:checked]:ring-1 has-[:checked]:ring-primary has-[:checked]:ring-inset has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
          >
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-raised text-lg font-bold text-primary group-has-[:checked]:bg-surface"
            >
              {code === "en" ? "Aa" : "ع"}
            </span>
            <span lang={code} className="min-w-0 flex-1 leading-6 font-bold text-ink">
              {p.languages[code]}
            </span>
            <input
              type="radio"
              name={`${id}-language`}
              value={code}
              checked={chosen === code}
              onChange={() => onChoose(code)}
              className="size-5.5 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-control bg-surface checked:border-[6px] checked:border-primary focus-visible:outline-none"
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Theme: Light, Dark or System, applied as soon as it is chosen (kept in the browser). */
export function ThemeChoiceField({
  id,
  labels,
  quiet = false,
}: {
  id: string;
  /** The modes' names where a design words them differently (the content admin's "النظام"). */
  labels?: Record<ThemeChoice, string>;
  /** The content admin's look: the other modes' icons grey, on the muted surface. */
  quiet?: boolean;
}) {
  const { dict } = useI18n();
  const p = dict.parentProfile;
  const names = labels ?? p.themes;
  const [theme, setThemeChoice] = useThemeChoice();
  return (
    <fieldset>
      <legend className="mb-6 leading-6 font-bold text-ink">{p.theme}</legend>
      {/* The segmented control: a pill on bg/raised, the chosen mode on the surface. On a
          phone it takes the whole width, the three modes sharing it. */}
      <div
        className={`flex items-center gap-1 rounded-full p-1.5 sm:inline-flex sm:p-3 ${quiet ? "bg-surface-muted" : "bg-raised"}`}
      >
        {(["light", "dark", "system"] as const).map((choice) => {
          const Icon = THEME_ICONS[choice];
          return (
            <label
              key={choice}
              className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-3 leading-6 font-bold text-ink-muted has-[:checked]:h-14 has-[:checked]:bg-surface has-[:checked]:text-link has-[:checked]:shadow-[0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus sm:flex-none sm:px-4 sm:has-[:checked]:gap-4"
            >
              <input
                type="radio"
                name={`${id}-theme`}
                value={choice}
                checked={theme === choice}
                onChange={() => setThemeChoice(choice)}
                className="sr-only"
              />
              <Icon className={`size-4 ${quiet ? "" : "text-primary"}`} />
              {names[choice]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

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

/**
 * Notifications: four switches as checkboxes. The design has no Save, so each one saves when it
 * changes; it shows at once and goes back if the API refuses.
 */
export function NotificationsCard({ account, keep }: CardProps) {
  const { dict } = useI18n();
  const p = dict.parentProfile;
  const id = useId();
  const [saving, setSaving] = useState<NotificationKey>();
  const [status, setStatus] = useState<"saved" | "failed">();

  async function toggle(key: NotificationKey, on: boolean) {
    const session = getSession();
    if (!account || session.status !== "signed-in") return;
    setSaving(key);
    setStatus(undefined);
    keep({ ...account, notifications: { ...account.notifications, [key]: on } });
    const result = await updateNotifications(session.token, { [key]: on });
    setSaving(undefined);
    keep(result.ok ? result.data : account);
    setStatus(result.ok ? "saved" : "failed");
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={`flex flex-col gap-3 lg:gap-4 ${CARD} ${PHONE_PADDING} ${RAISED}`}
    >
      <h2 id={`${id}-title`} className={TITLE}>
        {p.notifications}
      </h2>
      {account ? (
        <ul className="flex flex-col gap-3 lg:gap-4">
          {NOTIFICATION_KEYS.map((key) => (
            <li key={key}>
              <label className="flex min-h-14 cursor-pointer items-center gap-3 leading-6 font-bold text-ink">
                <span className="relative grid size-6 shrink-0">
                  <input
                    type="checkbox"
                    checked={account.notifications[key]}
                    // Not disabled, which would drop the keyboard focus: a change waits instead.
                    aria-disabled={saving !== undefined || undefined}
                    aria-busy={saving === key || undefined}
                    onChange={(event) => {
                      if (saving === undefined) void toggle(key, event.target.checked);
                    }}
                    className={CHECKBOX}
                  />
                  <CheckIcon className="pointer-events-none absolute inset-0 m-auto size-4 text-on-primary opacity-0 peer-checked:opacity-100" />
                </span>
                {p.notificationLabels[key]}
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <Skeleton className="h-[264px] w-full rounded-xl" />
      )}
      <p role="status" className="sr-only">
        {status === "saved" ? p.notificationsSaved : ""}
      </p>
      {status === "failed" && <AlertBanner tone="danger">{p.notificationsFailed}</AlertBanner>}
    </section>
  );
}
