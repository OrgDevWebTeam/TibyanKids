import { AlertBanner, Button, SelectField, TextField } from "@tibyan/ui";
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
import { useLocation, useNavigate } from "react-router";
import {
  type FamilyAccount,
  accountChanges,
  updateFamilyAccount,
} from "@/shared/utils/family-account";
import { type AuthFieldError, NAME_MAX_LENGTH, nameError } from "@/shared/utils/auth-rules";
import { countryOptions } from "@/shared/utils/countries";
import { ChevronDownIcon, PencilIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "./frame-look";
import type { Locale } from "@/shared/i18n/config";
import { useI18n } from "@/shared/i18n/locale-data";
import { localizedPath } from "@/shared/i18n/paths";
import { rememberLocale } from "@/shared/i18n/preferred-locale";
import { getSession, updateSession, useSession } from "@/shared/session/session-store";
import { useThemeChoice } from "@/shared/utils/theme";
import { ChangeEmail } from "./change-email";
import { CARD, PHONE_PADDING, RAISED, TITLE, LINK, FIELD } from "./settings-look";
import type { CardProps } from "./parent-settings";
import { LanguageChoice, ThemeChoiceField } from "./settings-choices";

/** The name of a country in the page language, from its two-letter code. */
function countryName(locale: Locale, code: string): string {
  return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
}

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
