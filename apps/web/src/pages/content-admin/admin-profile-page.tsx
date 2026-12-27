import { AlertBanner, Button, Skeleton, TextField } from "@tibyan/ui";
import {
  type FormEvent,
  createContext,
  use,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/components/page-title";
import {
  ADMIN_NOTIFICATION_KEYS,
  type AdminNotificationKey,
  type ContentAdminAccount,
  ME,
  isNewEmail,
  nameChange,
  updateContentAdminAccount,
  updateContentAdminNotifications,
  useContentAdminAccount,
} from "@/features/account/content-admin-account";
import {
  type AuthFieldError,
  NAME_MAX_LENGTH,
  emailError,
  fill,
  nameError,
} from "@/features/auth/auth-rules";
import { CheckIcon, LockIcon, LogOutIcon, PencilIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING, initials } from "@/features/dashboard/parent-frame";
import { type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { localizedPath } from "@/i18n/paths";
import { rememberLocale } from "@/i18n/preferred-locale";
import { getSession, signOut, updateSession, useSession } from "@/lib/session/session-store";
import { useThemeChoice } from "@/lib/theme";
import { ChangeEmail } from "../dashboard/change-email";
import { emailCalls } from "@/features/account/family-account";
import {
  CARD,
  CHECKBOX,
  Detail,
  LanguageChoice,
  PHONE_PADDING,
  SecurityCard,
  TITLE,
  ThemeChoiceField,
} from "../dashboard/parent-settings";

// The content admin's Admin profile (tibyan v2, "content admin" · Admin profile, 434-168251, its
// Editing frame 571-209391, tablet, phone, Arabic and dark; docs/contracts/content-admin-profile.md):
// the header, Personal information and its edit form, Security (the password), Notifications and
// Log out. It follows Parent profile, whose cards it shares. Ola drew no pop-up for the password or a
// new email: those are the parent's.

/** Whose account the page shows: the content admin's, or the reviewer's Settings. */
type Where = {
  /** The account's API address. */
  base: string;
  title: string;
  intro: string;
  role: string;
  logOutBody: string;
  /** The reviewer has no notification switches. */
  notifications: boolean;
};
const WhereContext = createContext<Where | undefined>(undefined);
const useBase = () => use(WhereContext)?.base ?? ME;

export function Component() {
  const t = useI18n().dict.contentAdmin.profile;
  return (
    <AdminProfile
      base={ME}
      title={t.title}
      intro={t.intro}
      role={t.role}
      logOutBody={t.logOutBody}
      notifications
    />
  );
}

/**
 * The page itself. The reviewer's Settings (Mohammad, 2026-12-26: email, password, language and
 * theme) use it too: Ola drew none, so it follows the content admin's.
 */
export function AdminProfile(where: Where) {
  return (
    <WhereContext value={where}>
      <ProfilePage />
    </WhereContext>
  );
}

function ProfilePage() {
  const { dict, locale } = useI18n();
  const where = use(WhereContext)!;
  const t = { ...dict.contentAdmin.profile, ...where };
  const p = dict.parentProfile;
  const session = useSession();
  const navigate = useNavigate();
  const { state, reload, keep } = useContentAdminAccount(where.base);
  const account = state.status === "ready" ? state.account : undefined;
  const signedIn = session.status === "signed-in" ? session : undefined;
  const name = account?.name ?? signedIn?.name;

  const summary = [
    t.role,
    ...(account
      ? [
          fill(p.memberSince, {
            date: formatDate(locale, new Date(account.joinedAt), {
              month: "short",
              year: "numeric",
            }),
          }),
        ]
      : []),
  ].join(" · ");

  function logOut() {
    signOut();
    void navigate(`/${locale}/sign-in`);
  }

  return (
    <>
      <PageTitle title={t.title} />
      <div className="flex flex-col gap-1">
        <h1 className="text-[1.75rem] leading-9 font-bold text-ink lg:text-[2rem] lg:leading-10 rtl:leading-11 lg:rtl:leading-12">
          {t.title}
        </h1>
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{t.intro}</p>
      </div>

      {/* The header: the 96px avatar with the initials, over the name on a phone */}
      <section
        className={`flex flex-col gap-4 lg:flex-row lg:items-center ${CARD} ${PHONE_PADDING}`}
      >
        <span
          aria-hidden="true"
          className="grid size-24 shrink-0 place-items-center rounded-full bg-secondary text-[2rem] font-bold text-on-secondary"
        >
          {initials(name ?? account?.email ?? signedIn?.email ?? "", 2)}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          {name ? (
            <p className="truncate text-2xl leading-8 font-bold text-ink rtl:leading-9">
              <bdi>{name}</bdi>
            </p>
          ) : (
            <Skeleton className="h-8 w-40" />
          )}
          <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            {summary}
          </p>
        </div>
      </section>

      {state.status === "failed" && (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => void reload()}>
              {dict.common.retry}
            </Button>
          }
        >
          {dict.common.loadFailed}
        </AlertBanner>
      )}

      {/* Two columns from 1280px, the side one 420px; one column on a tablet and a phone */}
      <div className="grid items-start gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <InfoCard account={account} keep={keep} />

        <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
          <SecurityCard account={account} keep={keep} Icon={LockIcon} title={t.security} quiet />
          {where.notifications && <AdminNotificationsCard account={account} keep={keep} />}
          {/* Log out: the secondary button */}
          <section aria-labelledby="admin-log-out" className={`${CARD} ${PHONE_PADDING}`}>
            <div className="flex flex-wrap items-center gap-4 lg:gap-6">
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"
              >
                <LogOutIcon className="size-5 rtl:-scale-x-100" />
              </span>
              <div className="flex min-w-0 flex-1 basis-20 flex-col gap-1">
                <h2 id="admin-log-out" className="leading-6 font-bold text-ink">
                  {p.logOutTitle}
                </h2>
                <p className="text-caption font-medium text-ink-muted">{t.logOutBody}</p>
              </div>
              <Button variant="secondary" onClick={logOut}>
                {dict.dashboard.logOut}
              </Button>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

type CardProps = {
  /** Missing while the account loads, or when it could not be loaded. */
  account?: ContentAdminAccount;
  keep: (account: ContentAdminAccount) => void;
};

/** Personal information: the details, and the edit form behind the pencil. */
function InfoCard({ account, keep }: CardProps) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.profile;
  const p = dict.parentProfile;
  const session = useSession();
  const [theme] = useThemeChoice();
  const base = useBase();
  // A new email: POST {base}/email, /resend and /confirm (as the parent's)
  const calls = useMemo(() => emailCalls(base + "/email"), [base]);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<"changes" | "email">();
  // The new address typed in the form, for the email pop-up (the password, then the code)
  const [newEmail, setNewEmail] = useState<string>();
  const editButton = useRef<HTMLButtonElement>(null);
  const signedIn = session.status === "signed-in" ? session : undefined;
  const name = account?.name ?? signedIn?.name;
  const email = account?.email ?? signedIn?.email;

  function stopEditing(didSave: boolean) {
    setEditing(false);
    setSaved(didSave ? "changes" : undefined);
    requestAnimationFrame(() => editButton.current?.focus());
  }

  return (
    <section
      aria-labelledby="admin-info"
      className={`flex min-w-0 flex-col ${CARD} ${editing ? PHONE_PADDING : ""}`}
    >
      <div className={`flex items-center justify-between gap-2 ${editing ? "pb-4" : "pb-2"}`}>
        <h2 id="admin-info" className={TITLE}>
          {p.info}
        </h2>
        {!(editing && account) && (
          <button
            ref={editButton}
            type="button"
            aria-label={p.edit}
            aria-disabled={account ? undefined : "true"}
            onClick={() => {
              if (!account) return;
              setSaved(undefined);
              setEditing(true);
            }}
            className={`grid size-14 place-items-center rounded-full text-link hover:bg-secondary aria-disabled:cursor-not-allowed aria-disabled:text-ink-disabled ${FOCUS_RING}`}
          >
            <PencilIcon className="size-6" />
          </button>
        )}
      </div>
      {saved && (
        <div className="pb-4">
          <AlertBanner tone="success">
            {saved === "email" ? p.emailDialog.done : dict.dashboard.profile.saved}
          </AlertBanner>
        </div>
      )}
      {editing && account ? (
        <EditForm
          account={account}
          keep={keep}
          onCancel={() => stopEditing(false)}
          onSaved={(answer, changed, nextEmail) => {
            keep(answer);
            stopEditing(changed && !nextEmail);
            if (nextEmail) setNewEmail(nextEmail);
          }}
        />
      ) : (
        <dl className="flex flex-col divide-y divide-line">
          <Detail label={p.fullName}>
            {name ? <bdi>{name}</bdi> : <Skeleton className="h-6 w-32" />}
          </Detail>
          <Detail label={p.email}>
            {email ? <bdi>{email}</bdi> : <Skeleton className="h-6 w-48" />}
          </Detail>
          <Detail label={p.language}>
            <span lang={locale}>{p.languages[locale]}</span>
          </Detail>
          <Detail label={p.theme}>{t.themes[theme]}</Detail>
        </dl>
      )}
      {/* Outside the edit form: a form cannot hold another one */}
      {account && (
        <ChangeEmail
          // A new one each time, so it starts with the address typed
          key={newEmail ?? ""}
          open={newEmail !== undefined}
          account={account}
          calls={calls}
          initialEmail={newEmail}
          onClose={() => {
            setNewEmail(undefined);
            requestAnimationFrame(() => editButton.current?.focus());
          }}
          onChanged={(next) => {
            keep({ ...account, email: next });
            setNewEmail(undefined);
            setSaved("email");
          }}
        />
      )}
    </section>
  );
}

type EditFormProps = {
  account: ContentAdminAccount;
  keep: (account: ContentAdminAccount) => void;
  onCancel: () => void;
  /** `changed` is false when Save was pressed with nothing new; `email` is a new address to confirm. */
  onSaved: (account: ContentAdminAccount, changed: boolean, email?: string) => void;
};

/**
 * The Editing frame (571-209391): full name, email, the site language and the theme, then Cancel
 * and Save changes. The language and the theme apply as soon as they are chosen; Save is for the
 * name, and a new email opens its pop-up (the password, then the code sent to the new address).
 */
function EditForm({ account, keep, onCancel, onSaved }: EditFormProps) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.profile;
  const p = dict.parentProfile;
  const id = useId();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const base = useBase();
  const [name, setName] = useState(account.name);
  const [email, setEmail] = useState(account.email);
  const [chosen, setChosen] = useState<Locale>();
  const languageSaves = useRef(Promise.resolve());
  const [nameProblem, setNameProblem] = useState<AuthFieldError>();
  const [emailProblem, setEmailProblem] = useState<AuthFieldError>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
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
    void navigate(localizedPath(pathname, next), { replace: true, state: { keepPage: true } });
    languageSaves.current = languageSaves.current.then(async () => {
      const session = getSession();
      if (session.status !== "signed-in") return;
      const result = await updateContentAdminAccount(session.token, { locale: next }, base);
      if (result.ok) keep(result.data);
      else setFailed(true);
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const nameIssue = nameError(name);
    const newEmail = isNewEmail(account, email);
    const emailIssue = newEmail ? emailError(email.trim()) : undefined;
    setNameProblem(nameIssue);
    setEmailProblem(emailIssue);
    if (nameIssue) return document.getElementById(`${id}-name`)?.focus();
    if (emailIssue) return document.getElementById(`${id}-email`)?.focus();
    const session = getSession();
    if (session.status !== "signed-in") return;
    const changes = nameChange(account, name);
    let saved = account;
    const changed = Object.keys(changes).length > 0;
    if (changed) {
      setSaving(true);
      setFailed(false);
      const result = await updateContentAdminAccount(session.token, changes, base);
      setSaving(false);
      if (!result.ok) return setFailed(true);
      saved = result.data;
      updateSession({ name: saved.name });
    }
    onSaved(saved, changed, newEmail ? email.trim() : undefined);
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <TextField
        id={`${id}-name`}
        label={p.fullName}
        className="h-16"
        autoComplete="name"
        maxLength={NAME_MAX_LENGTH}
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={nameProblem && dict.auth.errors[nameProblem]}
      />
      <TextField
        id={`${id}-email`}
        label={p.email}
        className="h-16"
        type="email"
        dir="ltr"
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={emailProblem && dict.auth.errors[emailProblem]}
      />
      <hr className="border-line" />
      <LanguageChoice
        id={id}
        languages={languages}
        chosen={chosen ?? locale}
        onChoose={chooseLanguage}
      />
      <ThemeChoiceField id={id} labels={t.themes} quiet />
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

/**
 * Notifications: Review decisions, Reports on my content and Product news. As on Parent profile,
 * each one saves when it changes; it shows at once and goes back if the API refuses.
 */
function AdminNotificationsCard({ account, keep }: CardProps) {
  const { dict } = useI18n();
  const t = dict.contentAdmin.profile;
  const p = dict.parentProfile;
  const id = useId();
  const [saving, setSaving] = useState<AdminNotificationKey>();
  const [status, setStatus] = useState<"saved" | "failed">();

  async function toggle(key: AdminNotificationKey, on: boolean) {
    const session = getSession();
    if (!account || session.status !== "signed-in") return;
    setSaving(key);
    setStatus(undefined);
    keep({ ...account, notifications: { ...account.notifications, [key]: on } });
    const result = await updateContentAdminNotifications(session.token, { [key]: on });
    setSaving(undefined);
    keep(result.ok ? result.data : account);
    setStatus(result.ok ? "saved" : "failed");
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={`flex flex-col gap-3 lg:gap-4 ${CARD} ${PHONE_PADDING}`}
    >
      <h2 id={`${id}-title`} className={TITLE}>
        {p.notifications}
      </h2>
      {account ? (
        <ul className="flex flex-col gap-3 lg:gap-4">
          {ADMIN_NOTIFICATION_KEYS.map((key) => (
            <li key={key}>
              <label className="flex min-h-14 cursor-pointer items-center gap-3 leading-6 font-bold text-ink">
                <span className="relative grid size-6 shrink-0">
                  <input
                    type="checkbox"
                    checked={account.notifications[key]}
                    // Not disabled, which would drop the keyboard focus: a change waits instead
                    aria-disabled={saving !== undefined || undefined}
                    aria-busy={saving === key || undefined}
                    onChange={(event) => {
                      if (saving === undefined) void toggle(key, event.target.checked);
                    }}
                    className={CHECKBOX}
                  />
                  <CheckIcon className="pointer-events-none absolute inset-0 m-auto size-4 text-on-primary opacity-0 peer-checked:opacity-100" />
                </span>
                {t.notificationLabels[key]}
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <Skeleton className="h-[200px] w-full rounded-xl" />
      )}
      <p role="status" className="sr-only">
        {status === "saved" ? p.notificationsSaved : ""}
      </p>
      {status === "failed" && <AlertBanner tone="danger">{p.notificationsFailed}</AlertBanner>}
    </section>
  );
}
